import { v2 as cloudinary } from 'cloudinary';
import { config } from '../config/index.ts';

cloudinary.config({
  cloud_name: config.CLOUDINARY_CLOUD_NAME,
  api_key: config.CLOUDINARY_API_KEY,
  api_secret: config.CLOUDINARY_API_SECRET,
  secure: true,
});

export async function uploadImages(paths: string[]) {
  const uploads = paths.map((path) =>
    cloudinary.uploader.upload(path, {
      folder: 'ai-shorts',
      resource_type: 'image',
      use_filename: true,
    }),
  );

  return Promise.all(uploads);
}
