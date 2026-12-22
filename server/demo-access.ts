import { createHash, timingSafeEqual } from 'node:crypto';
type Request = { headers: { authorization?: string } };
type Response = {
  setHeader: (name: string, value: string) => unknown;
  status: (code: number) => { send: (text: string) => unknown };
};
type NextFunction = () => void;

function digest(value: string) {
  return createHash('sha256').update(value).digest();
}

// Защита платного API на демонстрационном хостинге.
// Проверяющему достаточно пароля; аккаунты и хранение встреч не нужны.
export function demoAccess(token: string) {
  const expected = digest('demo:' + token);
  return (req: Request, res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    if (header?.startsWith('Basic ')) {
      const supplied = Buffer.from(header.slice(6), 'base64').toString('utf8');
      if (timingSafeEqual(digest(supplied), expected)) return next();
    }
    res.setHeader('WWW-Authenticate', 'Basic realm="Meeting Notes", charset="UTF-8"');
    res.setHeader('Cache-Control', 'no-store');
    res.status(401).send('Для демонстрации нужен пароль доступа.');
  };
}
