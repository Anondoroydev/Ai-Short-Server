import type { Request } from 'express';
import createHttpError from 'http-errors';
import { unlink } from 'node:fs/promises';
import { logger } from '../config/winstonLogger.ts';
import { prisma } from '../lib/prisma.ts';
import { sanitizeErrorMessage } from '../utils/sanitizeErrorMessage.ts';
import { generateImageWithAI, generateVideoWithAi } from './ai.service.ts';
import { uploadImages } from './cloudinary.service.ts';

export async function listProjectsService(req: Request) {
  return prisma.project.findMany({
    where: {
      userId: req.user!.id,
      generatedImage: { not: '' },
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function getProjectService(req: Request) {
  const projectId = req.params.id;
  if (typeof projectId !== 'string') {
    return null;
  }

  return prisma.project.findFirst({
    where: { id: projectId, userId: req.user!.id },
  });
}

export async function createProjectService(req: Request) {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.id },
  });

  if (!user || user.credits < 5) {
    throw new Error('Insufficient credits. You need at least 5 credits.');
  }

  const files = req.files as {
    [fieldName: string]: Express.Multer.File[];
  };

  const productImage = files?.productImage?.[0];
  const modelImage = files?.modelImage?.[0];

  if (!productImage || !modelImage) {
    throw new Error('Images required');
  }

  // 2. Deduct credits upfront
  await prisma.user.update({
    where: { id: user.id },
    data: { credits: { decrement: 5 } },
  });

  let project;

  try {
    // upload images
    const [productUpload, modelUpload] = await uploadImages([
      productImage.path,
      modelImage.path,
    ]);

    // create project record
    project = await prisma.project.create({
      data: {
        ...req.body,
        productImage: productUpload?.secure_url as string,
        modelImage: modelUpload?.secure_url as string,
        generatedImage: '',
        generatedVideo: '',
        userId: req.user!.id,
      },
    });

    // 3. Generate AI image
    const generatedImage = await generateImageWithAI(
      productImage,
      modelImage,
      req.body,
    );

    unlink(productImage.path);
    unlink(modelImage.path);

    // update project with result
    return await prisma.project.update({
      where: { id: project.id },
      data: { generatedImage },
    });
  } catch (error) {
    const message = sanitizeErrorMessage(error);
    // 4. If anything fails, refund the credits
    await prisma.user.update({
      where: { id: user.id },
      data: { credits: { increment: 5 } },
    });

    // Log the error for your own debugging
    logger.error(`Generation failed, credits refunded: ${message}`);
    unlink(productImage.path);
    unlink(modelImage.path);
    throw new Error(
      'Image generation failed. Your credits have been refunded. Please try again later.',
      { cause: error },
    );
  }
}

export async function generateVideoService(req: Request) {
  const activeSubscription = await prisma.subscription.findFirst({
    where: {
      userId: req.user!.id,
      status: 'ACTIVE',
      endDate: { gt: new Date() },
    },
    select: { id: true },
  });

  if (!activeSubscription) {
    throw createHttpError(
      403,
      'Video generation is available to paid subscribers. Choose a plan to continue.',
    );
  }

  const user = await prisma.user.findUnique({
    where: { id: req.user!.id },
  });

  if (!user || user.credits < 10) {
    throw new Error('Insufficient credits. You need at least 10 credits.');
  }

  const { projectId } = req.body;

  const project = await prisma.project.findUnique({
    where: { id: projectId, userId: user.id },
    include: { user: true },
  });
  if (!project) {
    throw new Error('Project not found');
  }
  if (!project.generatedImage) {
    throw new Error('Generated image not found');
  }
  if (project.generatedVideo) {
    throw new Error('Video already generated');
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { credits: { decrement: 10 } },
  });

  try {
    const generatedVideo = await generateVideoWithAi(project);
    return await prisma.project.update({
      where: { id: project.id },
      data: { generatedVideo },
    });
  } catch (error) {
    const message = sanitizeErrorMessage(error);
    //  If anything fails, refund the credits
    await prisma.user.update({
      where: { id: user.id },
      data: { credits: { increment: 10 } },
    });

    // Log the error for your own debugging
    logger.error(`Generation failed, credits refunded: ${message}`);
    throw new Error(
      'Video generation failed. Your credits have been refunded. Please try again later.',
      { cause: error },
    );
  }
}
