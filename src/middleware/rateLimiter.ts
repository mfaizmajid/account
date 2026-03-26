import rateLimit from 'express-rate-limit';

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { success: false, message: 'Terlalu banyak percubaan log masuk. Cuba lagi selepas 15 minit.' },
  standardHeaders: true, legacyHeaders: false,
});

export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  message: { success: false, message: 'Terlalu banyak permintaan. Cuba lagi kemudian.' },
  standardHeaders: true, legacyHeaders: false,
});
