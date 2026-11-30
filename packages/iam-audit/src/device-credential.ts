import { DEMO_AGENTS, DEMO_STATIONS, type StationSecret } from './demo-directory.ts';
import { hashesEqual, sha256Hex } from './hash.ts';

const DUMMY_HASH = sha256Hex('invalid-device-secret');

export interface StationPrincipal {
  kind: 'KIOSK';
  deviceId: string;
  stationId: string;
  factoryId: string;
  direction: 'IN' | 'OUT';
  enabled: boolean;
  agentId: string;
}

export interface AgentPrincipal {
  kind: 'AGENT';
  deviceId: string;
  agentId: string;
  factoryId: string;
}

export type DeviceAuthFailure = {
  ok: false;
  error: 'DEVICE_UNAUTHENTICATED';
  message: string;
};

export class DeviceCredentialService {
  private readonly stations = new Map<string, { record: StationSecret; keySha256: string }>();
  private readonly agents = new Map<string, { agentId: string; factoryId: string; keySha256: string }>();

  constructor(stations: readonly StationSecret[] = DEMO_STATIONS, agents: readonly { agentId: string; factoryId: string; devKey: string }[] = DEMO_AGENTS) {
    for (const station of stations) {
      this.stations.set(station.stationId, { record: station, keySha256: sha256Hex(station.devKey) });
    }
    for (const agent of agents) {
      this.agents.set(agent.agentId, {
        agentId: agent.agentId,
        factoryId: agent.factoryId,
        keySha256: sha256Hex(agent.devKey),
      });
    }
  }

  /**
   * Header kiosk của TV5: `x-station-id` và `x-station-key`.
   * Trạm tắt (`enabled = false`) vẫn xác thực được; việc từ chối quét thuộc nghiệp vụ trạm.
   * Nếu truyền `agentFactoryId` thì trạm phải thuộc đúng nhà máy của Agent đó.
   */
  authenticateStation(input: {
    stationId?: string;
    stationKey?: string;
    agentFactoryId?: string;
  }): { ok: true; station: StationPrincipal } | DeviceAuthFailure {
    const stored = this.stations.get(input.stationId ?? '');
    const presented = sha256Hex(input.stationKey ?? '');
    const keyMatches = hashesEqual(presented, stored?.keySha256 ?? DUMMY_HASH);
    if (!stored || !keyMatches || (input.agentFactoryId && stored.record.factoryId !== input.agentFactoryId)) {
      return { ok: false, error: 'DEVICE_UNAUTHENTICATED', message: 'Trạm không xác thực được' };
    }
    return {
      ok: true,
      station: {
        kind: 'KIOSK',
        deviceId: stored.record.stationId,
        stationId: stored.record.stationId,
        factoryId: stored.record.factoryId,
        direction: stored.record.direction,
        enabled: stored.record.enabled,
        agentId: stored.record.agentId,
      },
    };
  }

  /**
   * Header tạm của TV3: `x-agent-id` và `x-agent-key`.
   * TV2 chưa chốt tên header. Principal không có khóa ký QR.
   */
  authenticateAgent(input: { agentId?: string; agentKey?: string }): { ok: true; agent: AgentPrincipal } | DeviceAuthFailure {
    const stored = this.agents.get(input.agentId ?? '');
    const presented = sha256Hex(input.agentKey ?? '');
    const keyMatches = hashesEqual(presented, stored?.keySha256 ?? DUMMY_HASH);
    if (!stored || !keyMatches) {
      return { ok: false, error: 'DEVICE_UNAUTHENTICATED', message: 'Agent không xác thực được' };
    }
    return {
      ok: true,
      agent: {
        kind: 'AGENT',
        deviceId: stored.agentId,
        agentId: stored.agentId,
        factoryId: stored.factoryId,
      },
    };
  }
}
