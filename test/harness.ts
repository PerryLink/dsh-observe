/**
 * Shared test harness: REAL Cordis `Context`, REAL `SessionStore`/`Session`
 * from the 0.2.3-alpha.4 peers, and the REAL storage seam
 * (dsh-storage + dsh-storage-json backend + dsh-storage-domain facility)
 * rooted in a per-mount temp directory. Only the network edge (global
 * `fetch`) is scripted, per test.
 *
 * @module dsh-observe/test/harness
 */

import { Context } from '@deepseek-ai/cordis'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import Storage from '@deepseek-ai/dsh-storage'
import { apply as jsonApply, Config as jsonConfig } from '@deepseek-ai/dsh-storage-json'
import { apply as domainApply, Config as domainConfig } from '@deepseek-ai/dsh-storage-domain'
import SessionStore from '@deepseek-ai/dsh-session-store'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import { buildSessionHeader, checkSessionLog, SessionId } from '@deepseek-ai/dsh-session'
import type { Session, SessionEvent, SessionHeader, SessionHeaderMeta, SessionLogOffset } from '@deepseek-ai/dsh-session'
import { ArraySessionData } from '@deepseek-ai/dsh-session-data'

/** Optional seed/header knobs for {@link createSession}. */
export interface CreateSessionOptions {
  /** Full header to use instead of building one from `meta`. */
  readonly header?: SessionHeader
  /** Storage fields for the generated header. */
  readonly meta?: SessionHeaderMeta
  /** Seed events for a new session. */
  readonly seed?: readonly SessionEvent[]
  /** Inherited cut when `seed` is a fork image. */
  readonly inheritedEventCount?: SessionLogOffset
}

/**
 * Create a store-owned session from array-backed data, preserving the removed
 * synchronous store-create contract (synchronous return, `session/created`
 * announced). The effect releases the store entry and the data on unload.
 * @param ctx - context owning the mounted `SessionStore`.
 * @param id - explicit session id (the new API has no auto-id).
 * @param options - optional header, seed, and inherited cut.
 * @returns the entered and announced session.
 */
export function createSession(ctx: Context, id: SessionId, options: CreateSessionOptions = {}): Session {
  const header = options.header ?? buildSessionHeader(id, options.meta)
  const data = new ArraySessionData(
    checkSessionLog(id, header, options.seed, options.inheritedEventCount, 'snapshot'),
    ctx.sessionData,
  )
  const session = ctx.sessions.prepare(data, { mode: 'create' })
  ctx.effect(function* () {
    const detach = ctx.sessions.enter(session)
    try {
      ctx.sessions.announce(session)
    } catch (error) {
      detach()
      throw error
    }
    yield async () => {
      await data.close()
      detach()
    }
  }, 'test: createSession')
  return session
}

/** Everything a mounted base hands back to a test. */
export interface BaseHarness {
  /** The mounting context (sessions + storage + domain facility). */
  readonly ctx: Context
  /** A real session created on the mounted store. */
  readonly session: Session
  /** The storage backend root (owned by the caller; delete on teardown). */
  readonly root: string
}

/**
 * Mount real session/store/domain services. The storage backend is the real
 * JSON backend rooted in a fresh temp directory; the caller removes it.
 * @param sessionId - session id to create (defaults to `observe-harness`).
 * @returns the mounted base.
 */
export async function mountBase(sessionId = 'observe-harness'): Promise<BaseHarness> {
  const ctx = new Context()
  // 0.2.3-alpha.4 -> 0.3.0-alpha.1: array session data binds the `sessionData`
  // service it is constructed with, so the harness mounts the persisted data
  // service before creating the first Session.
  await ctx.plugin(PersistedSessionDataService)
  await ctx.plugin(SessionStore)
  const session = createSession(ctx, SessionId(sessionId))
  const root = await mkdtemp(path.join(tmpdir(), 'observe-test-'))
  await ctx.plugin(Storage)
  await ctx.plugin({ apply: jsonApply, Config: jsonConfig, inject: ['storage'] }, { root })
  await ctx.plugin({ apply: domainApply, Config: domainConfig, inject: ['storage'] }, { backend: 'json' })
  return { ctx, session, root }
}

/** Remove the temp root a base was mounted on (only own mkdtemp dirs). */
export async function unmountBase(base: BaseHarness): Promise<void> {
  const expected = path.join(tmpdir(), 'observe-test-')
  if (!base.root.startsWith(expected)) throw new Error(`refusing to remove non-harness dir: ${base.root}`)
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await rm(base.root, { recursive: true, force: true })
      return
    } catch (error) {
      if (attempt === 2) throw error
      await sleep(50)
    }
  }
}

/** Fake timers settle: resolve after `ms`. */
export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}
