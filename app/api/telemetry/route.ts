import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/mongo';

export async function POST(request: NextRequest) {
  try {
    const { generationId, sandboxId, status, errors } = await request.json();

    if (!generationId) {
      return NextResponse.json({
        success: false,
        error: 'generationId is required'
      }, { status: 400 });
    }

    if (!status || !['success', 'compile-error'].includes(status)) {
      return NextResponse.json({
        success: false,
        error: 'status must be either success or compile-error'
      }, { status: 400 });
    }

    const db = await getDb();
    const updateData: any = {
      status,
      updatedAt: new Date()
    };

    if (sandboxId) {
      updateData.sandboxId = sandboxId;
    }

    if (errors) {
      updateData.errors = errors;
    }

    const result = await db.collection('telemetry').updateOne(
      { generationId },
      { $set: updateData }
    );

    if (result.matchedCount === 0) {
      // Fallback: if record doesn't exist, upsert it so we don't lose the telemetry
      await db.collection('telemetry').updateOne(
        { generationId },
        {
          $set: {
            generationId,
            sandboxId: sandboxId || 'unknown',
            status,
            errors: errors || [],
            timestamp: new Date(),
            updatedAt: new Date()
          }
        },
        { upsert: true }
      );
    }

    console.log(`[telemetry] Successfully logged status '${status}' for generation: ${generationId}`);

    return NextResponse.json({
      success: true,
      message: 'Telemetry logged successfully'
    });

  } catch (error) {
    console.error('[telemetry-api] Error logging telemetry:', error);
    return NextResponse.json({
      success: false,
      error: (error as Error).message
    }, { status: 500 });
  }
}
