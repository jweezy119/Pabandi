import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockDecodeVin } = vi.hoisted(() => ({ mockDecodeVin: vi.fn() }));

vi.mock('../../services/autoRepairGuardrails.service', () => ({
  decodeVinWithNhtsa: mockDecodeVin,
}));

import vehiclesRouter from '../vehicles.routes';

describe('GET /api/v1/vehicles/decode-vin/:vin', () => {
  let server: any;
  let baseUrl = '';

  function app() {
    const app = express();
    app.use('/api/v1/vehicles', vehiclesRouter);
    return app;
  }

  beforeAll(async () => {
    server = app().listen(0);
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns the decoded year/make/model/trim under data', async () => {
    mockDecodeVin.mockResolvedValue({
      vin: '1HGCM82633A004352',
      year: 2021,
      make: 'Toyota',
      model: 'Camry',
      trim: 'LE',
    });

    const res = await fetch(`${baseUrl}/api/v1/vehicles/decode-vin/1HGCM82633A004352`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      data: {
        vin: '1HGCM82633A004352',
        year: 2021,
        make: 'Toyota',
        model: 'Camry',
        trim: 'LE',
      },
    });
    expect(mockDecodeVin).toHaveBeenCalledWith('1HGCM82633A004352');
  });

  it('propagates decode failures as 400 with an error body', async () => {
    mockDecodeVin.mockRejectedValue(new Error('NHTSA unavailable'));

    const res = await fetch(`${baseUrl}/api/v1/vehicles/decode-vin/1HGCM82633A004352`);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      success: false,
      error: 'NHTSA unavailable',
    });
  });

  it('returns an empty data object when the manufacturer has no details', async () => {
    mockDecodeVin.mockResolvedValue({ vin: '1HGCM82633A004352' });

    const res = await fetch(`${baseUrl}/api/v1/vehicles/decode-vin/1HGCM82633A004352`);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ vin: '1HGCM82633A004352' });
  });
});