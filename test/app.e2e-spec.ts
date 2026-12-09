import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('MineSafe API (e2e)', () => {
  let app: INestApplication;

  const mockPrismaService = {
    $connect: jest.fn(),
    $disconnect: jest.fn(),
    $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    user: { findUnique: jest.fn() },
  };

  beforeAll(async () => {
    process.env.DATABASE_URL =
      process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/minesafe';
    process.env.JWT_SECRET =
      process.env.JWT_SECRET ?? 'test-secret-key-at-least-32-characters-long';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrismaService)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        errorHttpStatusCode: 422,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/health returns 200', async () => {
    const res = await request(app.getHttpServer()).get('/api/health').expect(200);
    expect(res.body.data.status).toBe('ok');
  });

  it('POST /api/auth/register rejects ADMIN role with 422', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        firstName: 'Test',
        lastName: 'Admin',
        email: 'test.admin@minesafe.local',
        password: 'MineSafe@2026!',
        requestedRole: 'ADMIN',
        positionId: '00000000-0000-0000-0000-000000000001',
        siteId: '00000000-0000-0000-0000-000000000002',
      })
      .expect(422);

    expect(res.body.code).toBe('VALIDATION_FAILED');
  });

  it('GET /api/employees without token returns 401', async () => {
    await request(app.getHttpServer()).get('/api/employees').expect(401);
  });
});
