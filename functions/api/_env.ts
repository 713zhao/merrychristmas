import type { GoogleEnv } from './_google'
import { d1Store, type D1Like, type StatsEnv, type StatsStore } from './_stats'

export type Env = GoogleEnv & StatsEnv & { DB?: D1Like }
export interface Ctx { request: Request; env: Env }

export const storeOf = (env: Env): StatsStore | null => (env.DB ? d1Store(env.DB) : null)
