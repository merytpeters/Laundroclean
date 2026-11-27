import multer from 'multer';
import { BadRequest } from './errorHandler.js';

const upload = multer();

const PROFILE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_PROFILE_IMAGE_TYPES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
]);

/**
 * Profile-avatar-only uploader. Kept separate from the shared `upload` export so
 * payment uploads (and any other multer consumer) keep their existing behaviour.
 */
export const profileImageUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: PROFILE_IMAGE_MAX_BYTES, files: 1 },
    fileFilter: (_req, file, cb: (error: Error | null, acceptFile?: boolean) => void) => {
        if (!ALLOWED_PROFILE_IMAGE_TYPES.has(file.mimetype)) {
            cb(new BadRequest('Profile picture must be a JPEG, PNG or WebP image'));
            return;
        }
        cb(null, true);
    },
}).single('avatar');

export default upload;
