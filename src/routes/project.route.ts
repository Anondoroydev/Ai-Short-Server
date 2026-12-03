import e, { type Router } from 'express';
import {
  createProject,
  getProject,
  listProjects,
  generateVideo,
  downloadProjectImage,
} from '../controllers/project.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { upload } from '../middleware/uploadMiddleware.js';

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
