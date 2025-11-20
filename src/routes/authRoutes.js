import express from 'express';
import bcrypt from 'bcryptjs';
import { logger } from '../lib/logger.js';
import { body, validationResult } from 'express-validator';
import { Usuario } from '../models/index.js';
import { generarToken, verificarToken } from '../middlewares/auth.js';
import { authLimiter } from '../middlewares/rateLimiter.js';

export const authRouter = express.Router();

// Aplicar rate limiter a login
authRouter.post(
  '/login',
  authLimiter,
  [body('email').isEmail(), body('password').isLength({ min: 6 })],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { email, password } = req.body;
    const user = await Usuario.findOne({ where: { email } });
    if (!user) {
      logger.warn('auth_login_failed', { email });
      return res.status(401).json({ error: 'Credenciales inválidas' });
    }

    const ok = await bcrypt.compare(password, user.contraseña_hash);
    if (!ok) {
      logger.warn('auth_login_failed', { email });
      return res.status(401).json({ error: 'Credenciales inválidas' });
    }

    const token = generarToken({ usuario_id: user.usuario_id, rol: user.rol, email: user.email });
    logger.info('auth_login_success', { usuario_id: user.usuario_id, email: user.email });
    res.json({ token, rol: user.rol });
  }
);

// Validar token existente
authRouter.get('/validate', verificarToken, async (req, res) => {
  try {
    // Si llegamos aquí, el token es válido (verificado por el middleware)
    const user = await Usuario.findByPk(req.user.usuario_id, {
      attributes: ['usuario_id', 'nombre', 'email', 'rol']
    });
    
    if (!user) {
      logger.warn('auth_validate_failed', { usuario_id: req.user?.usuario_id });
      return res.status(401).json({ error: 'Usuario no encontrado' });
    }
    
    logger.info('auth_validate_success', { usuario_id: user.usuario_id });
    res.json({ 
      valid: true, 
      user: {
        usuario_id: user.usuario_id,
        nombre: user.nombre,
        email: user.email,
        rol: user.rol
      }
    });
  } catch (error) {
    logger.warn('auth_validate_failed', { error: error?.message });
    res.status(401).json({ error: 'Token inválido' });
  }
});
