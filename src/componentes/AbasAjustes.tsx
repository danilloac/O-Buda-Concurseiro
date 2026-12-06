import { NavLink } from 'react-router-dom'

const ABAS = [
  { rota: '/configuracao', nome: 'Configuração' },
  { rota: '/planos', nome: 'Planos' },
  { rota: '/equivalencias', nome: 'Tec × edital' },
  { rota: '/conta', nome: 'Conta' },
]

/** Abas do topo das telas de Ajustes (no lugar de quatro itens no menu). */
export function AbasAjustes() {
  return (
    <nav className="segmentado abas-ajustes" aria-label="Ajustes">
      {ABAS.map((a) => (
        <NavLink key={a.rota} to={a.rota} className={({ isActive }) => (isActive ? 'ativo' : '')}>
          {a.nome}
        </NavLink>
      ))}
    </nav>
  )
}
