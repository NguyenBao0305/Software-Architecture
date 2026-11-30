import { randomBytes } from 'node:crypto';
import type { ActorContext } from '../../core/src/scan-vocabulary.ts';
import { DemoDirectory, FACTORY_NAMES, type DemoUser } from './demo-directory.ts';
import { hashesEqual, sha256Hex } from './hash.ts';

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

export interface LoginResult {
  access_token: string;
  expires_at: string;
}

export interface MeResponse {
  employee_id: string;
  display_name: string;
  allowed_factories: { factory_id: string; name: string }[];
}

interface StoredSession {
  actor: ActorContext;
  displayName: string;
  expiresAtMs: number;
}

export class SessionService {
  private readonly sessions = new Map<string, StoredSession>();
  private readonly directory: DemoDirectory;
  private readonly now: () => Date;

  constructor(directory: DemoDirectory, now: () => Date = () => new Date()) {
    this.directory = directory;
    this.now = now;
  }

  login(username: string, password: string): LoginResult | null {
    const presented = sha256Hex(password);
    const user = this.directory.findByUsername(username);
    const passwordMatches = hashesEqual(presented, this.directory.passwordSha256);
    if (!user || !passwordMatches) return null;

    const accessToken = randomBytes(24).toString('base64url');
    const expiresAtMs = this.now().getTime() + SESSION_TTL_MS;
    this.sessions.set(sha256Hex(accessToken), {
      actor: this.directory.toActor(user),
      displayName: user.displayName,
      expiresAtMs,
    });
    return { access_token: accessToken, expires_at: new Date(expiresAtMs).toISOString() };
  }

  logout(accessToken: string): void {
    this.sessions.delete(sha256Hex(accessToken));
  }

  actorFromAuthorization(header: string | undefined): ActorContext | null {
    return this.sessionFromAuthorization(header)?.actor ?? null;
  }

  meFromAuthorization(header: string | undefined): MeResponse | null {
    const session = this.sessionFromAuthorization(header);
    if (!session) return null;
    return this.toMe(session.actor, session.displayName);
  }

  toMe(actor: ActorContext, displayName?: string): MeResponse {
    const user: DemoUser | undefined = this.directory.findByEmployeeId(actor.employeeId);
    return {
      employee_id: actor.employeeId,
      display_name: displayName ?? user?.displayName ?? actor.employeeId,
      allowed_factories: actor.allowedFactories.map((factoryId) => ({
        factory_id: factoryId,
        name: FACTORY_NAMES[factoryId] ?? factoryId,
      })),
    };
  }

  private sessionFromAuthorization(header: string | undefined): StoredSession | null {
    const matched = /^Bearer (.+)$/.exec(header ?? '');
    if (!matched?.[1]) return null;
    const session = this.sessions.get(sha256Hex(matched[1]));
    if (!session) return null;
    if (session.expiresAtMs <= this.now().getTime()) {
      this.sessions.delete(sha256Hex(matched[1]));
      return null;
    }
    return session;
  }
}
