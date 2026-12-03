import { useRef, useState } from 'react'
import { ConfirmAction, usePlayerActions } from './player-actions'
import { authorizeSubstituteRequest } from './player-data'
import { isUpcoming } from './player-rules'

export function SubstituteApproval({ request, game, authorized }) {
  const { pending, run } = usePlayerActions()
  const [confirm, setConfirm] = useState(false)
  const trigger = useRef(null)
  function close() {
    setConfirm(false)
    trigger.current?.focus()
  }
  async function approve() {
    const saved = await run(async () => {
      if (!authorized() || !isUpcoming(game) || request.status !== 'Pending') {
        throw new Error('Only pending requests for upcoming games can be approved by an authorized account.')
      }
      await authorizeSubstituteRequest(request.request_id)
    }, 'Substitute request approved. The 12-hour free-agent priority period has started.')
    if (saved) close()
  }
  return <>
    <div className="actions"><button className="primary" type="button" ref={trigger} disabled={pending || confirm}
      onClick={() => setConfirm(true)}>Approve request</button></div>
    {confirm && <ConfirmAction title="Approve substitute request?" label="Confirm approval" onConfirm={approve}
      onClose={close} pending={pending}>
      <p>Approval opens the request and begins the 12-hour free-agent priority period.</p>
    </ConfirmAction>}
  </>
}
