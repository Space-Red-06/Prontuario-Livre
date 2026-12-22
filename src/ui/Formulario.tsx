// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useLayoutEffect, useRef, useState, type ComponentProps, type SubmitEvent } from 'react'
import { aplicarCampos, lerCampos, mudancas, type Campos } from './campos'
import { AvisoRascunho } from './comum'
import { useRascunho, type ChaveRascunho } from './rascunho'

interface Props extends Omit<ComponentProps<'form'>, 'onSubmit' | 'ref'> {
  rascunho: ChaveRascunho
  /** Devolve true quando salvou. Com false (valor inválido, confirmação negada), o texto continua sem salvar. */
  aoEnviar: (e: SubmitEvent<HTMLFormElement>) => Promise<boolean>
}

/**
 * O `<form>` do prontuário: o que foi preenchido e não foi salvo sobrevive ao bloqueio e ao fechamento do app.
 * Vale para todo campo com `name`, controlado pelo React ou não; senha e arquivo ficam de fora (ui/campos.ts).
 */
export function Formulario({ rascunho, aoEnviar, onInput, onChange, onClick, children, ...resto }: Props) {
  const ref = useRef<HTMLFormElement>(null)
  const base = useRef<Campos | null>(null)
  const restaurando = useRef(false)
  const { recuperado, anotar, aoSalvar } = useRascunho<Campos>(rascunho)
  const [avisar, setAvisar] = useState(recuperado !== undefined)

  // `data-nao-salvo` faz as outras telas perguntarem antes de sair (ui/textoNaoSalvo.ts).
  const marcar = () => {
    const form = ref.current
    if (!form || restaurando.current) return
    const mudou = () => mudancas(base.current ?? {}, lerCampos(form))
    form.toggleAttribute('data-nao-salvo', mudou() !== null)
    anotar(mudou)
  }

  useLayoutEffect(() => {
    const form = ref.current
    if (!form || base.current) return
    base.current = lerCampos(form)
    if (!recuperado) return
    restaurando.current = true
    // Em etapas: há campo que só aparece depois de outro ("Outro" em Pronomes).
    let etapas = 5
    const aplicar = () => {
      if (!aplicarCampos(form, recuperado) && --etapas > 0) return queueMicrotask(aplicar)
      restaurando.current = false
      marcar()
    }
    queueMicrotask(aplicar)
    // Só ao montar: outra chave é outro formulário (use `key`).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <form
      {...resto}
      ref={ref}
      data-rascunho={rascunho}
      onInput={(e) => {
        onInput?.(e)
        marcar()
      }}
      onChange={(e) => {
        onChange?.(e)
        marcar()
      }}
      onClick={(e) => {
        onClick?.(e)
        // Botão que muda um campo ("Voltar à mensagem padrão").
        if ((e.target as Element).closest('button[type=button]')) marcar()
      }}
      onSubmit={(e) => {
        e.preventDefault()
        const form = e.currentTarget
        // Já aqui, porque salvar pode trocar de tela; se não salvar, volta.
        form.removeAttribute('data-nao-salvo')
        void aoSalvar(() => aoEnviar(e))
          .catch((erro: unknown) => {
            marcar()
            throw erro
          })
          .then((salvou) => {
            if (!salvou) return marcar()
            setAvisar(false)
            // Depois de o React redesenhar com o que foi salvo.
            setTimeout(() => (base.current = lerCampos(form)), 0)
          })
      }}
    >
      {avisar && <AvisoRascunho solto={false} />}
      {children}
    </form>
  )
}
