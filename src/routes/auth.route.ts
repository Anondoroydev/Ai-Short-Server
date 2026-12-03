import e, { type Router } from 'express';
import {
  getCurrentUserController,
  loginCallbackController,
  loginController,
  logoutController,
} from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
const router: Router = e.Router();

router.get('/auth/google/login', loginController);
router.get('/auth/google/callback', loginCallbackController);
router.get('/auth/me', authenticate, getCurrentUserController);
router.get('/auth/logout', authenticate, logoutController);

export const authRouter = router;
