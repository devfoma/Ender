import { NextRequest } from 'next/server';

declare global {
  var activeSandbox: any;
  var activeSandboxProvider: any;
}

export const dynamic = 'force-dynamic';

function parseViteLogs(logs: string[]) {
  let status: 'starting' | 'building' | 'ready' | 'error' | 'idle' = 'idle';
  let progress = 'Idle';
  const errors: string[] = [];

  for (const line of logs) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const lower = trimmed.toLowerCase();

    if (lower.includes('failed to resolve import') || 
        lower.includes('error:') || 
        lower.includes('internal server error') ||
        lower.includes('syntaxerror') ||
        lower.includes('failed to compile') ||
        lower.includes('errors during build')) {
      status = 'error';
      progress = trimmed;
      errors.push(trimmed);
    } else if (lower.includes('building for production') || lower.includes('building...')) {
      status = 'building';
      progress = 'Building for production...';
    } else if (lower.includes('transforming') || trimmed.match(/\d+ modules transformed/)) {
      status = 'building';
      progress = trimmed;
    } else if (lower.includes('rendering chunks')) {
      status = 'building';
      progress = 'Rendering chunks...';
    } else if (lower.includes('built in') || lower.includes('ready in') || lower.includes('server restarted') || lower.includes('local:')) {
      status = 'ready';
      progress = trimmed;
    } else if (lower.includes('starting') || lower.includes('vite v') || lower.includes('npm run dev')) {
      status = 'starting';
      progress = 'Vite starting...';
    }
  }

  return { status, progress, errors };
}

export async function GET(req: NextRequest) {
  const responseStream = new TransformStream();
  const writer = responseStream.writable.getWriter();
  const encoder = new TextEncoder();

  const provider = global.activeSandbox || global.activeSandboxProvider;

  if (!provider) {
    // Send a message and close
    const payload = JSON.stringify({
      success: false,
      error: 'No active sandbox',
      status: 'idle',
      progress: 'No active sandbox'
    });
    writer.write(encoder.encode(`data: ${payload}\n\n`));
    writer.close();
    return new Response(responseStream.readable, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
      },
    });
  }

  let isClosed = false;

  const cleanup = () => {
    if (isClosed) return;
    isClosed = true;
    clearInterval(intervalId);
    try {
      writer.close();
    } catch (e) {
      // Ignore
    }
  };

  req.signal.addEventListener('abort', cleanup);

  let lastLogsHash = '';

  const checkLogs = async () => {
    if (isClosed) return;

    try {
      // Run tail command on sandbox to get last 50 lines of vite.log
      const result = await provider.runCommand('tail -n 50 /tmp/vite.log');
      const stdout = result.stdout || '';
      
      if (isClosed) return;

      const lines = stdout.split('\n').filter(Boolean);
      const parsed = parseViteLogs(lines);

      const logsHash = stdout; // Simple hash/equality check
      
      // Even if logs haven't changed, send a heartbeat/status check periodically
      // or send if changed. Let's send the status and lines
      const payload = JSON.stringify({
        success: true,
        status: parsed.status,
        progress: parsed.progress,
        errors: parsed.errors,
        logs: lines.slice(-20) // Only send last 20 lines for preview/live logs
      });

      writer.write(encoder.encode(`data: ${payload}\n\n`));
    } catch (error) {
      if (isClosed) return;
      
      const payload = JSON.stringify({
        success: false,
        error: (error as Error).message,
        status: 'error',
        progress: 'Failed to read Vite logs'
      });
      writer.write(encoder.encode(`data: ${payload}\n\n`));
    }
  };

  // Initial check
  await checkLogs();

  // Poll every 1000ms
  const intervalId = setInterval(checkLogs, 1000);

  return new Response(responseStream.readable, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
    },
  });
}
