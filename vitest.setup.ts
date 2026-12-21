import { vi } from 'vitest'

// Os testes usam sempre o mesmo "hoje" (só a data é fingida), para não mudarem com o calendário,
// por exemplo quando a reta final começa.
vi.useFakeTimers({ toFake: ['Date'] })
vi.setSystemTime(new Date('2026-12-21T12:00:00'))
