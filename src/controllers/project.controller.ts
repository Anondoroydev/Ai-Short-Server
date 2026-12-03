import type { Request, Response } from 'express';
import createHttpError from 'http-errors';
import axios from 'axios';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';
import {
  createProjectService,
  getProjectService,
  listProjectsService,
  generateVideoService,
} from '../services/project.service.js';

export async function listProjects(req: Request, res: Response) {
  try {
    const projects = await listProjectsService(req);
    res.json({
      success: true,
      data: projects,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message:
        error instanceof Error ? error.message : 'Failed to load projects',
    });
  }
}

export async function getProject(req: Request, res: Response) {
  try {
    const project = await getProjectService(req);
    if (!project) {
      res.status(404).json({
        success: false,
        message: 'Project not found',
      });
      return;
    }

    res.json({
      success: true,
      data: project,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message:
        error instanceof Error ? error.message : 'Failed to load project',
    });
  }
}

export async function downloadProjectImage(req: Request, res: Response) {
  try {
    const project = await getProjectService(req);
    if (!project) {
      return res.status(404).json({
        success: false,
        message: 'Project not found',
      });
    }
    if (!project.generatedImage) {
      return res.status(404).json({
        success: false,
        message: 'Generated image not found',
      });
    }

    const imageUrl = new URL(project.generatedImage);
    if (
      imageUrl.protocol !== 'https:' ||
      imageUrl.hostname !== 'res.cloudinary.com' ||
      imageUrl.port
    ) {
      return res.status(502).json({
        success: false,
        message: 'Generated image URL is not supported for download',
      });
    }

    const imageResponse = await axios.get<Readable>(imageUrl.toString(), {
      responseType: 'stream',
      timeout: 30_000,
      maxRedirects: 0,
    });
    const contentType = imageResponse.headers['content-type'];
    if (typeof contentType !== 'string' || !contentType.startsWith('image/')) {
      imageResponse.data.destroy();
      return res.status(502).json({
        success: false,
        message: 'Generated file is not an image',
      });
    }

    const baseName =
      project.projectName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 80) || 'generated-image';
    const extension = contentType.split('/')[1]?.split(';')[0] || 'jpg';

    res.setHeader('Content-Type', contentType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${baseName}.${extension}"`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    await pipeline(imageResponse.data, res);
  } catch (error) {
    if (res.headersSent) {
      res.destroy(error instanceof Error ? error : undefined);
      return;
    }
    res.status(502).json({
      success: false,
      message: 'Unable to download generated image',
    });
  }
}

export async function createProject(req: Request, res: Response) {
  try {
    const project = await createProjectService(req);
    res.json({
      success: true,
      data: project,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message:
        error instanceof Error ? error.message : 'Project creation failed',
    });
  }
}
export async function generateVideo(req: Request, res: Response) {
  try {
    const project = await generateVideoService(req);
    res.json({
      success: true,
      data: project,
    });
  } catch (error) {
    const statusCode = createHttpError.isHttpError(error)
      ? error.statusCode
      : 500;
    res.status(statusCode).json({
      success: false,
      message:
        error instanceof Error ? error.message : 'Video generation failed',
    });
  }
}
