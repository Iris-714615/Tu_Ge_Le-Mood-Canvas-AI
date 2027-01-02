import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import type { BillingIssue, Reconciliation } from '../../billing/billing-reconciliation'
import { planById } from '../../account-entitlements'
import { Badge } from '../../components/ui/badge'
import { adminFetch, formatEpoch } from './api'

const copy: Record<BillingIssue, [string, string, string, string]> = {
  ok: ['未见异常', 'Matched', '', ''],
  identity: ['归属冲突', 'Identity conflict', '核对订单与订阅归属，暂停人工补发。', 'Verify ownership before granting credits.'],
  missing: ['缺少发放流水', 'Grant missing', '核实收款后检查回调重试。', 'Confirm settlement and inspect webhook retries.'],
  duplicate: ['疑似重复发放', 'Possible double grant', '核对首期订单和账期的两笔流水。', 'Compare the initial order and invoice grants.'],
  refund: ['撤回待核对', 'Reversal missing', '检查退款或终止回调及撤回记录。', 'Check the refund or termination event and its reversal.'],
  pending: ['到账标记待同步', 'Sync pending', '已有流水，请勿重复补发。', 'Grant recorded. Do not issue more credits.'],
  failed: ['扣款失败记录', 'Failed payment', '查看后续账期是否已恢复。', 'Check later cycles for recovery.'],
  past_due: ['订阅逾期', 'Past due', '核对扣款重试进度。', 'Review payment retry status.'],
  legacy: ['历史记录待核对', 'Unmapped history', '缺少账期关联凭证，请人工核对。', 'Verify the legacy invoice manually.'],
  units: ['额度不符', 'Credit mismatch', '核对套餐额度与实际发放次数。', 'Compare plan allowance and granted credits.'],
}
export function BillingReconciliation({ actor, zh }: { actor: string; zh: boolean }) {
  const [page, setPage] = useState(1)
  const [exceptions, setExceptions] = useState(false)
  const query = useQuery({
    queryKey: ['billing-reconciliation', actor, page],
    queryFn: () => adminFetch<Reconciliation>('/api/admin/billing-reconciliation', { query: { page } }),
    retry: false,
  })
  const data = query.isError ? null : query.data
  const issues = data?.items.filter(row => row.issue !== 'ok') ?? []
  const visible = exceptions ? issues : data?.items ?? []
  const action = 'rounded-full border bg-background px-3 py-1.5 text-xs font-medium shadow-xs hover:bg-muted disabled:opacity-45'
  return <section className="space-y-4 rounded-2xl border bg-card p-5 shadow-xs" aria-busy={query.isFetching}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-lg font-semibold">{zh ? '会员额度对账' : 'Membership reconciliation'}</h2>
        <p className="text-xs text-muted-foreground">{zh ? '只读核对订单、订阅、账期与额度流水。统计仅限本页。' : 'Read-only comparison of orders, subscriptions, cycles and credits on this page.'}</p></div>
      <button type="button" className={action} disabled={query.isFetching} onClick={() => void query.refetch()}>{zh ? '重新核对' : 'Refresh'}</button>
    </div>
    {query.isError ? <p role="alert" className="text-sm text-destructive-ink">{zh ? '无法读取账本，请检查访问权限、数据库绑定和迁移状态。' : 'Ledger unavailable. Check permissions, database bindings and migrations.'}</p> : !data ? <p role="status">{zh ? '正在核对…' : 'Checking…'}</p> : <>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Badge variant="info">{zh ? '本页记录' : 'Records'} {data.items.length}</Badge>
        <Badge variant={issues.length ? 'warning' : 'secondary'}>{zh ? '待核对' : 'Review'} {issues.length}</Badge>
        <label className="ml-auto flex items-center gap-2 text-xs"><input type="checkbox" checked={exceptions} onChange={e => setExceptions(e.target.checked)} />{zh ? '仅看本页待核对项' : 'Only show items for review'}</label>
      </div>
      <div className="divide-y border-y">{visible.length ? visible.map(row => {
        const plan = planById(row.planId)
        const labels = copy[row.issue]
        const kind = zh ? { order: '订单', subscription: '订阅', cycle: '账期' }[row.kind] : row.kind
        return <div key={`${row.kind}-${row.reference}-${row.record}`} className="grid items-center gap-2 py-3 text-sm md:grid-cols-[1fr_1.4fr_auto]">
          <div>{kind} · {zh ? plan.name : plan.nameEn}<div className="font-mono text-xs text-muted-foreground">…{row.reference}</div></div>
          <div><Badge variant={row.issue === 'ok' ? 'success' : 'warning'}>{labels[zh ? 0 : 1]}</Badge>{row.issue !== 'ok' && <p className="mt-1 text-xs text-muted-foreground">{labels[zh ? 2 : 3]}</p>}</div>
          <time className="text-xs text-muted-foreground">{formatEpoch(row.updatedAt, zh ? 'zh' : 'en')}</time>
        </div>
      }) : <p role="status" className="py-5 text-sm">{data.items.length ? (zh ? '本页没有待核对项。' : 'No items for review on this page.') : (zh ? '暂无可核对记录。' : 'No records available.')}</p>}</div>
      <div className="flex items-center justify-end gap-3 text-xs"><button type="button" className={action} disabled={page === 1} onClick={() => setPage(page - 1)}>{zh ? '上一页' : 'Previous'}</button>{zh ? `第 ${page} 页` : `Page ${page}`}<button type="button" className={action} disabled={!data.hasMore} onClick={() => setPage(page + 1)}>{zh ? '下一页' : 'Next'}</button></div>
    </>}
  </section>
}
