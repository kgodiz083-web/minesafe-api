import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';

@Injectable()
export class SiteIpGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const rawAllowed = this.configService.get<string>('ALLOWED_IPS', '').trim();
    if (!rawAllowed) {
      return true;
    }

    const allowedIps = rawAllowed
      .split(',')
      .map((ip) => ip.trim())
      .filter(Boolean);

    if (allowedIps.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const clientIp = this.extractClientIp(request);

    if (!clientIp || !allowedIps.includes(clientIp)) {
      throw new ForbiddenException({
        code: 'SITE_ACCESS_RESTRICTED',
        message: 'Clock-in and clock-out are only allowed from an authorized mine site network.',
      });
    }

    return true;
  }

  private extractClientIp(request: Request): string {
    const forwarded = request.headers['x-forwarded-for'];
    const rawIp =
      typeof forwarded === 'string'
        ? forwarded.split(',')[0].trim()
        : Array.isArray(forwarded)
          ? forwarded[0]?.trim()
          : (request.ip ?? request.socket?.remoteAddress ?? '');

    return (rawIp ?? '').replace(/^::ffff:/, '');
  }
}
