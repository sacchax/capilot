import express, { type Request, type Response } from 'express';
import { z } from 'zod';

interface UserParams {
  id: string;
}

interface UserResponse {
  id: string;
  name: string;
  email: string;
}

interface CreateUserBody {
  name: string;
  email: string;
}

const CreateUserSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
});

export const router = express.Router();

router.get('/health', (_request, response) => response.json({ status: 'ok' }));

router.get(
  '/users/:id',
  (request: Request<UserParams, UserResponse>, response: Response<UserResponse>) =>
    response.json({ id: request.params.id, name: 'Demo User', email: 'demo@example.com' }),
);

router.post(
  '/users',
  (
    request: Request<Record<string, never>, UserResponse, CreateUserBody>,
    response: Response<UserResponse>,
  ) => {
    CreateUserSchema.parse(request.body);
    return response.status(201).json({ id: 'user_1', ...request.body });
  },
);
