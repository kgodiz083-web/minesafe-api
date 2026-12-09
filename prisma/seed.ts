import { AccountStatus, EmploymentStatus, PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding MineSafe database...');

  // 1. Positions
  const positionTitles = [
    'System Administrator',
    'Shift Supervisor',
    'Payroll Officer',
    'Driller',
    'Truck Operator',
    'Excavator Operator',
    'Mechanic',
    'Safety Officer',
  ];

  const positions: Record<string, string> = {};
  for (const title of positionTitles) {
    const pos = await prisma.position.upsert({
      where: { title },
      update: {},
      create: { title },
    });
    positions[title] = pos.id;
  }

  // 2. Mine Sites
  const siteData = [
    { name: 'North Open Pit', location: 'Surigao del Norte - Sector A' },
    { name: 'South Processing Plant', location: 'Surigao del Norte - Sector B' },
    { name: 'Central Warehouse', location: 'Surigao del Norte - Main Depot' },
  ];

  const sites: Record<string, string> = {};
  for (const s of siteData) {
    const site = await prisma.mineSite.upsert({
      where: { name: s.name },
      update: {},
      create: { name: s.name, location: s.location, isActive: true },
    });
    sites[s.name] = site.id;
  }

  // 3. Shifts (using fixed UTC time base 1970-01-01)
  const dayShift = await prisma.shift.upsert({
    where: { name: 'Day' },
    update: {},
    create: {
      name: 'Day',
      startTime: new Date('1970-01-01T06:00:00.000Z'),
      endTime: new Date('1970-01-01T15:00:00.000Z'),
      isOvernight: false,
      breakMinutes: 60,
      graceMinutes: 10,
    },
  });

  const nightShift = await prisma.shift.upsert({
    where: { name: 'Night' },
    update: {},
    create: {
      name: 'Night',
      startTime: new Date('1970-01-01T18:00:00.000Z'),
      endTime: new Date('1970-01-01T03:00:00.000Z'),
      isOvernight: true,
      breakMinutes: 60,
      graceMinutes: 10,
    },
  });

  const defaultPasswordHash = await bcrypt.hash('MineSafe@2026!', 10);

  // 4. Admin Employee & User
  const adminEmp = await prisma.employee.upsert({
    where: { employeeNo: 'EMP-0001' },
    update: {},
    create: {
      employeeNo: 'EMP-0001',
      firstName: 'System',
      lastName: 'Admin',
      contactNo: '09170000001',
      positionId: positions['System Administrator'],
      siteId: sites['Central Warehouse'],
      shiftId: dayShift.id,
      dailyRate: 1500.0,
      hireDate: new Date('2026-01-01'),
      employmentStatus: EmploymentStatus.ACTIVE,
    },
  });

  const adminUser = await prisma.user.upsert({
    where: { email: 'admin@minesafe.local' },
    update: {},
    create: {
      employeeId: adminEmp.id,
      email: 'admin@minesafe.local',
      passwordHash: defaultPasswordHash,
      role: Role.ADMIN,
      accountStatus: AccountStatus.ACTIVE,
    },
  });

  // 5. Payroll Officer
  const payrollEmp = await prisma.employee.upsert({
    where: { employeeNo: 'EMP-0002' },
    update: {},
    create: {
      employeeNo: 'EMP-0002',
      firstName: 'Elena',
      lastName: 'Santos',
      contactNo: '09170000002',
      positionId: positions['Payroll Officer'],
      siteId: sites['Central Warehouse'],
      shiftId: dayShift.id,
      dailyRate: 1200.0,
      hireDate: new Date('2026-01-15'),
      employmentStatus: EmploymentStatus.ACTIVE,
    },
  });

  await prisma.user.upsert({
    where: { email: 'payroll.santos@minesafe.local' },
    update: {},
    create: {
      employeeId: payrollEmp.id,
      email: 'payroll.santos@minesafe.local',
      passwordHash: defaultPasswordHash,
      role: Role.PAYROLL_OFFICER,
      accountStatus: AccountStatus.ACTIVE,
      approvedBy: adminUser.id,
    },
  });

  // 6. Supervisor
  const supEmp = await prisma.employee.upsert({
    where: { employeeNo: 'EMP-0003' },
    update: {},
    create: {
      employeeNo: 'EMP-0003',
      firstName: 'Marco',
      lastName: 'Reyes',
      contactNo: '09170000003',
      positionId: positions['Shift Supervisor'],
      siteId: sites['North Open Pit'],
      shiftId: dayShift.id,
      dailyRate: 1100.0,
      hireDate: new Date('2026-02-01'),
      employmentStatus: EmploymentStatus.ACTIVE,
    },
  });

  await prisma.user.upsert({
    where: { email: 'supervisor.reyes@minesafe.local' },
    update: {},
    create: {
      employeeId: supEmp.id,
      email: 'supervisor.reyes@minesafe.local',
      passwordHash: defaultPasswordHash,
      role: Role.SUPERVISOR,
      accountStatus: AccountStatus.ACTIVE,
      approvedBy: adminUser.id,
    },
  });

  // 7. Workers (Crew under Marco Reyes)
  const workers = [
    {
      employeeNo: 'EMP-0004',
      firstName: 'Juan',
      lastName: 'Dela Cruz',
      email: 'worker.delacruz@minesafe.local',
      position: 'Driller',
      site: 'North Open Pit',
      shiftId: dayShift.id,
      dailyRate: 750.0,
    },
    {
      employeeNo: 'EMP-0005',
      firstName: 'Pedro',
      lastName: 'Mendoza',
      email: 'worker.mendoza@minesafe.local',
      position: 'Truck Operator',
      site: 'North Open Pit',
      shiftId: nightShift.id,
      dailyRate: 800.0,
    },
  ];

  for (const w of workers) {
    const emp = await prisma.employee.upsert({
      where: { employeeNo: w.employeeNo },
      update: {},
      create: {
        employeeNo: w.employeeNo,
        firstName: w.firstName,
        lastName: w.lastName,
        contactNo: '09170000004',
        positionId: positions[w.position],
        siteId: sites[w.site],
        shiftId: w.shiftId,
        supervisorId: supEmp.id,
        dailyRate: w.dailyRate,
        hireDate: new Date('2026-03-01'),
        employmentStatus: EmploymentStatus.ACTIVE,
      },
    });

    await prisma.user.upsert({
      where: { email: w.email },
      update: {},
      create: {
        employeeId: emp.id,
        email: w.email,
        passwordHash: defaultPasswordHash,
        role: Role.WORKER,
        accountStatus: AccountStatus.ACTIVE,
        approvedBy: adminUser.id,
      },
    });
  }

  console.log('Seed completed successfully.');
}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
