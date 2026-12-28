import {
  BadRequestException,
  HttpStatus,
  UnauthorizedException,
  type ArgumentsHost,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AllExceptionsFilter } from './all-exceptions.filter.js';

function makeHost(url = '/api/v1/test') {
  const json = vi.fn();
  const status = vi.fn(() => ({ json }));
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
      getRequest: () => ({ method: 'GET', url, originalUrl: url }),
    }),
  } as unknown as ArgumentsHost;
  return { host, status, json };
}

describe('AllExceptionsFilter', () => {
  it('formats HttpException consistently', () => {
    const filter = new AllExceptionsFilter(true);
    const { host, status, json } = makeHost('/api/v1/auth/login');

    filter.catch(new UnauthorizedException('Invalid email or password.'), host);

    expect(status).toHaveBeenCalledWith(HttpStatus.UNAUTHORIZED);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 401,
        error: 'Unauthorized',
        message: 'Invalid email or password.',
        path: '/api/v1/auth/login',
      }),
    );
  });

  it('preserves validation message arrays from BadRequestException', () => {
    const filter = new AllExceptionsFilter(true);
    const { host, status, json } = makeHost();

    filter.catch(new BadRequestException(['email must be an email']), host);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 400,
        error: 'Bad Request',
        message: ['email must be an email'],
      }),
    );
  });

  it('hides internal error messages and stack traces in production', () => {
    const filter = new AllExceptionsFilter(true);
    const { host, status, json } = makeHost();

    filter.catch(new Error('secret SQL query detail'), host);

    expect(status).toHaveBeenCalledWith(500);
    const payload = json.mock.calls[0][0];
    expect(payload.message).toBe('Internal server error.');
    expect(payload).not.toHaveProperty('stack');
  });
});
