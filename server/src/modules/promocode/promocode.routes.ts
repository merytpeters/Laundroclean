import express from 'express';
import UserAuth from '../../middlewares/auth.js';
import validate from '../../middlewares/validate.js';
import PromoController from './promo.controller.js';
import { PromoValidation } from '../../validation/index.js';

const router = express.Router();

// Public endpoint to validate/preview a promo for a service. An authenticated
// client only ever receives their own usage records.
router.get('/', UserAuth.optionalAuthenticate(), PromoController.getPromos);
router.get('/validate', validate(PromoValidation.promoCheck, 'query'), PromoController.validatePromo);


export default router;
