import { v2 as cloudinary } from 'cloudinary';
import { config } from '../config/index.js';

cloudinary.config({
  cloud_name: config.CLOUDINARY_CLOUD_NAME,
  api_key: config.CLOUDINARY_API_KEY,
  api_secret: config.CLOUDINARY_API_SECRET,
  secure: true,
});

export async function uploadImages(files: Express.Multer.File[]) {
  const uploads = files.map(
    (file) =>
      new Promise<Awaited<ReturnType<typeof cloudinary.uploader.upload>>>(
        (resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            {
              folder: 'ai-shorts',
              resource_type: 'image',
              use_filename: true,
              filename_override: file.originalname,
            },
            (error, result) => {
              if (error) {
                reject(error);
              } else if (!result) {
                reject(new Error('Cloudinary returned no image upload result'));
              } else {
                resolve(result);
              }
            },
          );
          stream.end(file.buffer);
        },
      ),
  );

  return Promise.all(uploads);
}
