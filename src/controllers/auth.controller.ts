import type { Request, Response } from 'express';
import { config } from '../config/index.ts';
import { logger } from '../config/winstonLogger.ts';
import { prisma } from '../lib/prisma.ts';
import {
  loginCallbackService,
  loginService,
  logoutService,
} from '../services/auth.service.ts';
import {
  clearRefreshTokenCookie,
  setRefreshTokenCookie,
} from '../utils/cookies.ts';

async function loginController(req: Request, res: Response) {
  const url = await loginService();
  res.redirect(url);
}

async function getCurrentUserController(req: Request, res: Response) {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Unauthorized' });
  }

  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: {
      id: true,
      name: true,
      email: true,
      picture: true,
      credits: true,
      subscriptions: {
        where: {
          status: 'ACTIVE',
          endDate: { gt: new Date() },
        },
        orderBy: { endDate: 'desc' },
        take: 1,
        select: { plan: true, endDate: true },
      },
    },
  });
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found' });
  }

  const activeSubscription = user.subscriptions[0] ?? null;

  return res.json({
    success: true,
    data: {
      id: user.id,
      name: user.name,
      email: user.email,
      picture: user.picture,
      credits: user.credits,
      isPaid: activeSubscription !== null,
      activeSubscription,
    },
  });
}

async function loginCallbackController(req: Request, res: Response) {
  const callbackUrl = new URL('/auth/callback', config.FRONTEND_URL);
  if (typeof req.query.error === 'string') {
    callbackUrl.searchParams.set(
      'error',
      `Google authorization failed: ${req.query.error}`,
    );
    return res.redirect(callbackUrl.toString());
  }
  if (typeof req.query.code !== 'string' || req.query.code.length === 0) {
    callbackUrl.searchParams.set('error', 'Missing Google authorization code');
    return res.redirect(callbackUrl.toString());
  }

  try {
    const { accessToken, refreshToken } = await loginCallbackService(
      req.query.code,
    );
    setRefreshTokenCookie(res, refreshToken);
    callbackUrl.searchParams.set('accessToken', accessToken);
    return res.redirect(callbackUrl.toString());
  } catch (error) {
    const oauthError =
      typeof error === 'object' &&
      error !== null &&
      'response' in error &&
      typeof error.response === 'object' &&
      error.response !== null &&
      'data' in error.response &&
      typeof error.response.data === 'object' &&
      error.response.data !== null &&
      'error' in error.response.data
        ? String(error.response.data.error)
        : null;

    const oauthMessages: Record<string, string> = {
      invalid_client:
        'Google OAuth rejected the configured Client ID or Client Secret',
      unauthorized_client:
        'Google OAuth client is not authorized for this redirect or consent configuration',
      redirect_uri_mismatch:
        'Google OAuth redirect URI does not match the Authorized redirect URI',
      invalid_grant:
        'Google OAuth code is invalid or expired; start a fresh login',
    };

    if (oauthError && oauthMessages[oauthError]) {
      callbackUrl.searchParams.set('error', oauthMessages[oauthError]);
    } else {
      callbackUrl.searchParams.set(
        'error',
        'Google sign-in failed. Please try again.',
      );
    }
    logger.error(
      `Google OAuth callback failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
    );
    return res.redirect(callbackUrl.toString());
  }
}

const logoutController = async (req: Request, res: Response) => {
  const token = req.cookies.refreshToken as string;
  const result = await logoutService(token);
  if (result) {
    clearRefreshTokenCookie(res);
  }
  res.json({ message: 'logout done' });
};

export {
  getCurrentUserController,
  loginCallbackController,
  loginController,
  logoutController,
};
