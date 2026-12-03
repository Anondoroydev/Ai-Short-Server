import e, { type Router } from 'express';
import {
  createProject,
  getProject,
  listProjects,
  generateVideo,
  downloadProjectImage,
} from '../controllers/project.controller.ts';
import { authenticate } from '../middleware/auth.middleware.ts';
import { upload } from '../middleware/uploadMiddleware.ts';

const router: Router = e.Router();

router
  .route('/projects')
  .get(authenticate, listProjects)
  .post(
    authenticate,
    upload.fields([
      { name: 'productImage', maxCount: 1 },
      { name: 'modelImage', maxCount: 1 },
    ]),
    createProject,
  );
router.get('/projects/:id', authenticate, getProject);
router.get('/projects/:id/image/download', authenticate, downloadProjectImage);
router.post('/generate-video', authenticate, generateVideo);

export const projectRouter = router;
