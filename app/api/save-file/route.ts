import { NextRequest, NextResponse } from 'next/server';
import { sandboxManager } from '@/lib/sandbox/sandbox-manager';

declare global {
  var activeSandboxProvider: any;
}

export async function POST(req: NextRequest) {
  try {
    const { sandboxId, filePath, content } = await req.json();

    if (!filePath) {
      return NextResponse.json({ success: false, error: 'filePath is required' }, { status: 400 });
    }

    let provider = sandboxId ? sandboxManager.getProvider(sandboxId) : sandboxManager.getActiveProvider();
    if (!provider) {
      provider = global.activeSandboxProvider;
    }

    if (!provider) {
      return NextResponse.json({ success: false, error: 'No active sandbox provider found' }, { status: 404 });
    }

    const normalizedPath = filePath.startsWith('/') ? filePath.slice(1) : filePath;

    await provider.writeFile(normalizedPath, content);

    return NextResponse.json({ success: true, message: `File ${normalizedPath} updated successfully` });
  } catch (error) {
    console.error('[save-file] Error saving file:', error);
    return NextResponse.json({ success: false, error: (error as Error).message }, { status: 500 });
  }
}
