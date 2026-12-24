import { Router } from 'express';
import {
    addCustomerMessage,
    createTicket,
    getAdminTickets,
    getMyTicket,
    getMyTickets,
    updateAdminTicket
} from '../controllers/support.controller.js';
import {
    createOrderCase,
    decideOrderCase,
    getAdminOrderCases,
    getMyOrderCases,
    recordManualRefund
} from '../controllers/order-case.controller.js';
import { verifyFirebaseToken } from '../middlewares/verifyIdToken.middleware.js';
import { requireAdmin } from '../middlewares/requireAdmin.middleware.js';

const router = Router();

router.use(verifyFirebaseToken);
router.post('/tickets', createTicket);
router.get('/tickets', getMyTickets);
router.get('/tickets/:ticketId', getMyTicket);
router.post('/tickets/:ticketId/messages', addCustomerMessage);

router.post('/orders/:orderId/cases', createOrderCase);
router.get('/cases', getMyOrderCases);

router.get('/admin/tickets', requireAdmin, getAdminTickets);
router.patch('/admin/tickets/:ticketId', requireAdmin, updateAdminTicket);
router.get('/admin/cases', requireAdmin, getAdminOrderCases);
router.post('/admin/cases/:caseId/decision', requireAdmin, decideOrderCase);
router.post('/admin/cases/:caseId/record-refund', requireAdmin, recordManualRefund);

export default router;
