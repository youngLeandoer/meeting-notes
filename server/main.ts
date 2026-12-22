import { config } from 'dotenv';
import { join } from 'node:path';
import type { Mode } from '../shared/meeting';
import { createApp } from './app';

function getMode(): Mode {
  if (process.argv.includes('--demo')) return 'demo';
  config({ quiet: true });
  const provider = process.env.LLM_PROVIDER ?? 'deepseek';
  if (provider !== 'ollama' && provider !== 'deepseek' && provider !== 'freeinference') {
    throw new Error('В LLM_PROVIDER укажите ollama, deepseek или freeinference.');
  }
  return provider;
}

async function main() {
  const mode = getMode();
  const development = process.argv.includes('--dev');
  const port = development ? 3000 : Number(process.env.PORT ?? 3000);
  const host = development ? '127.0.0.1' : process.env.HOST || '127.0.0.1';
  const publicCloud =
    (mode === 'deepseek' || mode === 'freeinference') &&
    !['127.0.0.1', 'localhost', '::1'].includes(host);
  const accessToken = process.env.DEMO_ACCESS_TOKEN?.trim();
  if (
    publicCloud &&
    (!accessToken ||
      accessToken.length < 16 ||
      !(
        mode === 'freeinference' ? process.env.FREEINFERENCE_API_KEY : process.env.DEEPSEEK_API_KEY
      )?.trim())
  ) {
    throw new Error(
      'Для внешнего доступа настройте ключ выбранного API и DEMO_ACCESS_TOKEN (от 16 символов).',
    );
  }
  const app = await createApp(mode, publicCloud ? accessToken : undefined);
  if (!development) app.useStaticAssets(join(__dirname, '../web'));
  await app.listen(port, host);
  console.log('Сервер запущен на ' + (await app.getUrl()) + ' (' + mode + ')');
}

void main();
