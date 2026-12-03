import { v2 as cloudinary } from 'cloudinary';
import { readFile } from 'node:fs/promises';
import { config } from '../config/index.js';
import { logger } from '../config/winstonLogger.js';
import { sanitizeErrorMessage } from '../utils/sanitizeErrorMessage.js';
import axios from 'axios';

const outputDimensions: Record<string, { width: number; height: number }> = {
  '9:16': { width: 576, height: 1024 },
  '16:9': { width: 1024, height: 576 },
  '1:1': { width: 1024, height: 1024 },
  '4:5': { width: 816, height: 1024 },
};

export async function generateImageWithAI(
  productImage: Express.Multer.File,
  modelImage: Express.Multer.File,
  body: GenerateImageInput,
) {
  try {
    const dimensions = outputDimensions[body.aspectRatio || '9:16'];
    if (!dimensions) {
      throw new Error(`Unsupported image aspect ratio: ${body.aspectRatio}`);
    }

    const [modelBuffer, productBuffer] = await Promise.all([
      readFile(modelImage.path),
      readFile(productImage.path),
    ]);
    const formData = new FormData();
    formData.append(
      'prompt',
      `Use image 0 as the person and image 1 as the product. Make the person naturally hold or use the product in realistic e-commerce imagery. Match lighting, shadows, scale, and perspective. Use professional studio lighting. ${body.userPrompt || ''}`,
    );
    formData.append('width', String(dimensions.width));
    formData.append('height', String(dimensions.height));
    formData.append(
      'input_image_0',
      new Blob([new Uint8Array(modelBuffer)], { type: modelImage.mimetype }),
      'model-image',
    );
    formData.append(
      'input_image_1',
      new Blob([new Uint8Array(productBuffer)], {
        type: productImage.mimetype,
      }),
      'product-image',
    );

    const response = await axios.post<{
      result?: { image?: string };
    }>(
      `https://api.cloudflare.com/client/v4/accounts/${config.CLOUDFLARE_ACCOUNT_ID}/ai/run/@cf/black-forest-labs/flux-2-klein-4b`,
      formData,
      {
        headers: {
          Authorization: `Bearer ${config.CLOUDFLARE_API_TOKEN}`,
        },
        timeout: 300000,
      },
    );
    const imageData = response.data.result?.image;
    if (!imageData) {
      throw new Error('Cloudflare image generation returned no image');
    }

    const upload = await cloudinary.uploader.upload(
      `data:image/jpeg;base64,${imageData}`,
      {
        folder: 'ai-shorts',
      },
    );

    return upload.secure_url;
  } catch (error) {
    const responseData = axios.isAxiosError(error)
      ? error.response?.data
      : undefined;
    const message = sanitizeErrorMessage(
      responseData ? JSON.stringify(responseData) : error,
    );
    logger.error(`AI Generation Error: ${message}`);
    throw new Error(`AI image generation failed: ${message}`, {
      cause: error,
    });
  }
}

export async function generateVideoWithAi(project: Project) {
  const prompt = `Make the person showcase the product which is ${project.productName} ${project.productDescription}`;

  if (!project.generatedImage) {
    throw new Error('Generated image not found');
  }
  const image = await axios.get(project.generatedImage, {
    responseType: 'arraybuffer',
  });
  const contentType = image.headers['content-type'];
  if (typeof contentType !== 'string' || !contentType.startsWith('image/')) {
    throw new Error('Generated image URL did not return an image');
  }
  const mimeType = contentType.split(';')[0];
  if (!mimeType) {
    throw new Error('Generated image response has no valid content type');
  }

  const imageBuffer = Buffer.from(image.data);
  const aspectRatio = project.aspectRatio === '16:9' ? '16:9' : '9:16';
  let response;
  try {
    response = await axios.post<{
      status?: string;
      steps?: Array<{
        content?: Array<{
          type?: string;
          data?: string;
        }>;
      }>;
    }>(
      'https://generativelanguage.googleapis.com/v1beta/interactions',
      {
        model: 'gemini-omni-1.2-flash',
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: imageBuffer.toString('base64'),
          },
          { type: 'text', text: prompt },
        ],
        response_format: {
          type: 'video',
          aspect_ratio: aspectRatio,
          resolution: '720p',
        },
        store: false,
      },
      {
        headers: {
          'x-goog-api-key': config.GOOGLE_GEMINI_API_KEY,
        },
        timeout: 600000,
      },
    );
  } catch (error) {
    const responseData = axios.isAxiosError(error)
      ? error.response?.data
      : undefined;
    const message = sanitizeErrorMessage(
      responseData ? JSON.stringify(responseData) : error,
    );
    throw new Error(`Gemini video generation failed: ${message}`, {
      cause: error,
    });
  }

  const videoData = response.data.steps
    ?.flatMap((step) => step.content ?? [])
    .find((part) => part.type === 'video' && part.data)?.data;
  if (!videoData) {
    throw new Error(
      `Gemini returned no video output (status: ${response.data.status || 'unknown'})`,
    );
  }

  const videoBuffer = Buffer.from(videoData, 'base64');
  if (videoBuffer.length === 0) {
    throw new Error('Gemini returned an empty video');
  }

  const upload = await new Promise<{ secure_url: string }>(
    (resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: 'ai-shorts',
          resource_type: 'video',
        },
        (error, result) => {
          if (error) {
            reject(error);
          } else if (!result) {
            reject(new Error('Cloudinary returned no video upload result'));
          } else {
            resolve(result);
          }
        },
      );
      stream.end(videoBuffer);
    },
  );

  return upload.secure_url;
}
