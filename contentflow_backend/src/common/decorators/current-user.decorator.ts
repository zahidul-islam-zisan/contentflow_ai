import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { UserPublic } from '../../modules/users/dto/user-response.dto.js';

export const CurrentUser = createParamDecorator(
  (field: keyof UserPublic | undefined, ctx: ExecutionContext) => {
    const request = ctx
      .switchToHttp()
      .getRequest<Request & { user?: UserPublic }>();
    const user = request.user;
    return field ? user?.[field] : user;
  },
);
