import { Router } from 'express';
import * as locationController from '../controllers/location.controller.js';

export const locationRouter = Router();

locationRouter.get('/wards', locationController.listWards);
locationRouter.get('/geolocate', locationController.geolocateApproximate);
