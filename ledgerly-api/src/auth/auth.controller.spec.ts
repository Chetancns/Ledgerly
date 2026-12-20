import { UnauthorizedException } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { User } from '../users/user.entity';
import { Repository } from 'typeorm';
import { Request, Response } from 'express';

describe('AuthController session errors', () => {
  const findOne = jest.fn();
  const controller = new AuthController(
    {} as AuthService,
    { findOne } as unknown as Repository<User>,
  );

  beforeEach(() => findOne.mockReset());

  it('returns an unauthorized error when the refresh cookie is missing', async () => {
    const request = { cookies: {} } as Request;
    await expect(controller.refresh(request, {} as Response)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('propagates database failures instead of treating them as a missing user', async () => {
    const failure = new Error('database unavailable');
    findOne.mockRejectedValue(failure);
    const request = { user: { sub: 'user-id' } } as unknown as Request;
    await expect(controller.me(request)).rejects.toBe(failure);
  });
});
