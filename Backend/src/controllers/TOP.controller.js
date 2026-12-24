import { stripe } from '../config/stripe.js';
import { asyncHandler } from '../utills/asyncHandler.js';
import { performTOP as performTOPService } from '../services/TOP.service.js';
import { settleStripeSession } from '../services/checkout.service.js';
import apiError from '../utills/apiError.js';

export const performTOP = asyncHandler(async (req, res) => {
  await performTOPService(req, res);
});

export const handlePaymentSuccess = asyncHandler(async (req, res) => {
  const sessionId = req.query.session_id;
  if (!sessionId) throw new apiError(400, 'Stripe session id is required');
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  await settleStripeSession(session, 'checkout.session.completed');

  const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
  const returnPath = session.metadata?.postId
    ? `/post/${session.metadata.postId}`
    : session.metadata?.productId
      ? `/product/${session.metadata.productId}`
      : '/buyer';
  return res.redirect(`${frontendUrl}${returnPath}?payment=success`);
});

export const handlePaymentCancel = asyncHandler(async (req, res) => {
  const sessionId = req.query.session_id;
  if (!sessionId) throw new apiError(400, 'Stripe session id is required');
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  await settleStripeSession(session, 'checkout.session.expired');

  const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
  const returnPath = session.metadata?.postId
    ? `/post/${session.metadata.postId}`
    : session.metadata?.productId
      ? `/product/${session.metadata.productId}`
      : '/buyer';
  return res.redirect(`${frontendUrl}${returnPath}?payment=cancel`);
});

export const updateTOPStatus = asyncHandler(async (req, res) => {
  throw new apiError(410, 'Payment status is now updated only from verified Stripe events');
});
