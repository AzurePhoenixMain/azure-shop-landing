import type { ActiveSession } from '../modules/auth/service.js';

declare global {
  namespace Express {
    interface Request {
      adminSession?: ActiveSession;
    }
  }
}
