// Dev runner for qwen-provider: start the simple proxy server with frontend hot rebuild
import { simpleProxyServer } from './server';
import fs from 'fs';
import path from 'path';

// Cảnh báo khi chạy bằng Bun
if ((globalThis as any).Bun !== undefined || process.versions?.bun !== undefined) {
	console.warn('');
	console.warn('╔══════════════════════════════════════════════════════════════╗');
	console.warn('║  ⚠️  WARNING: You are running LunaProxy with Bun runtime    ║');
	console.warn('║                                                              ║');
	console.warn('║  Bun does NOT support SOCKS proxy correctly.                 ║');
	console.warn('║  All SOCKS proxy connections will silently bypass the proxy  ║');
	console.warn('║  and use your direct IP instead.                             ║');
	console.warn('║                                                              ║');
	console.warn('║  This causes:                                                ║');
	console.warn('║  - IP verification returns direct IP (not proxy IP)          ║');
	console.warn('║  - Worker egress isolation does not work                     ║');
	console.warn('║  - Qwen anti-bot may block your requests                     ║');
	console.warn('║                                                              ║');
	console.warn('║  Please switch to pnpm:                                      ║');
	console.warn('║    pnpm install && pnpm run dev                              ║');
	console.warn('║                                                              ║');
	console.warn('║  Or npm:                                                     ║');
	console.warn('║    npm install && npm run dev                                 ║');
	console.warn('╚══════════════════════════════════════════════════════════════╝');
	console.warn('');
}

const port = Number(process.env.PORT || 3030);
const host = process.env.HOST || '0.0.0.0';

const sourceDir = './frontend/src';
const outJs = './public/assets/proxy-luna-app.js';
const mainJs = './public/assets/main.js';
const outCss = './public/styles.css';

// Lấy thời gian sửa đổi mới nhất trong thư mục nguồn
function getLatestMtime(dir: string): number {
	let latest = 0;
	if (!fs.existsSync(dir)) return latest;
	
	function walk(currentDir: string) {
		const files = fs.readdirSync(currentDir);
		for (const file of files) {
			const fullPath = path.join(currentDir, file);
			const stat = fs.statSync(fullPath);
			if (stat.isDirectory()) {
				walk(fullPath);
			} else {
				if (stat.mtimeMs > latest) {
					latest = stat.mtimeMs;
				}
			}
		}
	}
	walk(dir);
	return latest;
}

// Kiểm tra xem frontend có thay đổi so với bản build cũ không
function shouldRebuild(): boolean {
	if (!fs.existsSync(outJs) || !fs.existsSync(outCss)) {
		return true;
	}
	const sourceLatest = getLatestMtime(sourceDir);
	const outJsMtime = fs.statSync(outJs).mtimeMs;
	const outCssMtime = fs.statSync(outCss).mtimeMs;
	return sourceLatest > outJsMtime || sourceLatest > outCssMtime;
}

// Thực hiện build frontend
async function buildFrontend(): Promise<boolean> {
	const start = performance.now();
	try {
		const esbuild = require('esbuild');
		await esbuild.build({
			entryPoints: ['./frontend/src/main.tsx'],
			bundle: true,
			outfile: outJs,
			minify: false,
			loader: { '.tsx': 'tsx', '.ts': 'ts' },
		});

		// Sao chép CSS
		fs.copyFileSync('./frontend/src/styles.css', outCss);

		const duration = (performance.now() - start).toFixed(0);
		console.log(`[Frontend Build] Đã build xong giao diện mới trong ${duration}ms!`);
		return true;
	} catch (err) {
		console.error('[Frontend Build] Lỗi ngoại lệ khi build:', err);
		return false;
	}
}

(async () => {
	try {
		// 1. Kiểm tra build thông minh trước khi start
		if (shouldRebuild()) {
			console.log('[Frontend] Phát hiện mã nguồn thay đổi, đang tự động build lại...');
			await buildFrontend();
		} else {
			console.log('[Frontend] Giao diện không đổi (sử dụng bản build đã cache).');
		}

		// 2. Thiết lập Watcher tự động rebuild khi có thay đổi code
		let debounceTimeout: any = null;
		if (fs.existsSync(sourceDir)) {
			console.log(`[Watcher] Đang theo dõi các thay đổi trong thư mục ${sourceDir}...`);
			fs.watch(sourceDir, { recursive: true }, (eventType, filename) => {
				if (filename) {
					if (debounceTimeout) clearTimeout(debounceTimeout);
					debounceTimeout = setTimeout(async () => {
						console.log(`[Watcher] Phát hiện thay đổi tại ${filename}, đang rebuild giao diện...`);
						await buildFrontend();
					}, 150);
				}
			});
		}

		// 3. Khởi động server
		const portsToTry = [port, 8081, 3000, 0];
		const hostsToTry = [host, '0.0.0.0'];
		let started = false;
		for (const h of hostsToTry) {
			for (const p of portsToTry) {
				console.log(`Trying to start server on ${h}:${p}`);
				started = await simpleProxyServer.start(p, h);
				if (started) {
					console.log(`qwen-provider running in dev mode on ${h}:${p}`);
					break;
				}
				console.warn(`Port ${p} unavailable on ${h}, trying next`);
			}
			if (started) break;
		}
		if (!started) {
			console.error('Failed to start server on all tried ports');
			process.exit(1);
		}
	} catch (err) {
		console.error('Dev server error:', err);
		process.exit(1);
	}
})();

process.on('SIGINT', async () => {
	console.log('Stopping server...');
	//await simpleProxyServer.stop();
	process.exit(0);
});

export {};
