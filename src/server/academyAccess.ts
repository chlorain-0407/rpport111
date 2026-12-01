import type { Academy } from '@agentgo-tw/app-sdk';
import type { RequestHandler } from 'express';

export function requireAcademyAccess(
  academy: Pick<Academy, 'baseUrl' | 'env'>,
  allowLegacyAccess: boolean,
): RequestHandler {
  const loginUrl = new URL('/login', academy.baseUrl).href;

  return (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');

    if (req.academyService) {
      res.status(403).json({ code: 'ACCESS_DENIED', error: '本 App 尚未登記外部服務資料介面。' });
      return;
    }

    const member = req.academy;
    if (member?.user.uuid.trim() && (!academy.env || member.env === academy.env)) {
      next();
      return;
    }

    // The SDK also returns null when credential verification fails. Those requests
    // must never reach the pre-marketplace database, even during the transition.
    const hasCredential = ['authorization', 'x-academy-identity', 'x-academy-service']
      .some(name => {
        const value = req.get(name);
        return value !== undefined && (name === 'authorization' || value !== '-');
      });
    if (!member && !hasCredential && allowLegacyAccess && academy.env !== 'test') {
      next();
      return;
    }

    res.status(401).json({
      code: 'LOGIN_REQUIRED',
      error: '請登入 AI 研究所後開啟房仲報告書。',
      login_url: loginUrl,
    });
  };
}
