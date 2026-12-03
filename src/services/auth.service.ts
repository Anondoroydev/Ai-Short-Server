import axios from 'axios';
import { google } from 'googleapis';
import { config } from '../config/index.ts';
import { prisma } from '../lib/prisma.ts';
import {
  generateAccessToken,
  generateRefreshToken,
  hashToken,
} from '../utils/token.ts';

type GoogleIdTokenClaims = {
  iss: string;
  aud: string;
  sub: string;
  exp: string | number;
  email?: string;
  email_verified?: boolean | string;
  name?: string;
  picture?: string;
};

type GoogleUserInfo = {
  id: string;
  email: string;
  name: string;
  picture: string | null;
};

const oauth2Client = new google.auth.OAuth2(
  config.GOOGLE_CLIENT_ID,
  config.GOOGLE_CLIENT_SECRET,
  config.GOOGLE_REDIRECT_URL,
);

const getGoogleUserInfo = async (tokens: {
  id_token?: string | null;
}): Promise<GoogleUserInfo> => {
  try {
    oauth2Client.setCredentials(tokens);
    const oauth2 = google.oauth2({
      auth: oauth2Client,
      version: 'v2',
    });
    const { data } = await oauth2.userinfo.get();
    if (!data.id || !data.email) {
      throw new Error('Google userinfo response is missing an ID or email');
    }

    return {
      id: data.id,
      email: data.email,
      name: data.name || data.email,
      picture: data.picture || null,
    };
  } catch (userinfoError) {
    if (!tokens.id_token) {
      throw userinfoError;
    }

    const { data: claims } = await axios.get<GoogleIdTokenClaims>(
      'https://oauth2.googleapis.com/tokeninfo',
      {
        params: { id_token: tokens.id_token },
        timeout: 10_000,
      },
    );
    const expiresAt = Number(claims.exp);
    const emailVerified =
      claims.email_verified === true || claims.email_verified === 'true';

    if (
      !['accounts.google.com', 'https://accounts.google.com'].includes(
        claims.iss,
      ) ||
      claims.aud !== config.GOOGLE_CLIENT_ID ||
      !Number.isFinite(expiresAt) ||
      expiresAt <= Math.floor(Date.now() / 1000) ||
      !claims.sub ||
      !claims.email ||
      !emailVerified
    ) {
      throw new Error('Google ID token claims are invalid or incomplete');
    }

    return {
      id: claims.sub,
      email: claims.email,
      name: claims.name || claims.email,
      picture: claims.picture || null,
    };
  }
};

const loginService = async () => {
  const url = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: config.GOOGLE_SCOPES,
  });
  return url;
};
const loginCallbackService = async (code: string) => {
  const { tokens } = await oauth2Client.getToken(code);
  const userInfo = await getGoogleUserInfo(tokens);

  const user = await prisma.user.upsert({
    where: { email: userInfo.email },
    update: {
      name: userInfo.name,
      picture: userInfo.picture,
      googleId: userInfo.id,
    },
    create: {
      name: userInfo.name,
      email: userInfo.email,
      picture: userInfo.picture,
      googleId: userInfo.id,
    },
  });
  const { accessToken, refreshToken } = await createSession(user.id);

  return { accessToken, refreshToken };
};

const createSession = async (userId: string) => {
  const refreshToken = generateRefreshToken();
  const hashedToken = hashToken(refreshToken);

  await prisma.session.create({
    data: {
      userId,
      refreshToken: hashedToken,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });

  const accessToken = generateAccessToken(userId);

  return { accessToken, refreshToken };
};

const logoutService = async (token: string) => {
  const hashed = hashToken(token);
  const result = await prisma.session.deleteMany({
    where: { refreshToken: hashed },
  });
  return result.count;
};

export { createSession, loginCallbackService, loginService, logoutService };
