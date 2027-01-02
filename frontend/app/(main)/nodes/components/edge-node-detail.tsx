'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Clock,
  Pencil,
  Power,
  RefreshCw,
  Server,
  Trash2,
  Upload,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';

import { ConfirmDialog, PageContainer, PageHeader } from '@/components/common';
import { Button } from '@/components/ui/button';
import { NodeService, type NodeItem } from '@/lib/services/openflare';

import { AgentUpdateDialog } from './agent-update-dialog';
import { EdgeNodeProxyTab } from './edge-node-proxy-tab';
import { EdgeNodeSettingsTab } from './edge-node-settings-tab';
import { EdgeNodeTunnelTab } from './edge-node-tunnel-tab';
import { InstallCommand } from './install-command';
import { NodeDetailShell } from './node-detail-shell';
import { NodeEditorDialog } from './node-editor-dialog';
import { NodeHostResources } from './node-host-resources';
import { nodeObservabilityKey } from './node-observability-query';
import { NodePingPanel } from './node-ping-panel';
import { NodeRuntimeLogs } from './node-runtime-logs';
import { NodeStatusBadge } from './node-status-badge';
import {
  getEdgeStatusLabel,
  getEdgeStatusTone,
  getErrorMessage,
  getNodeStatusLabel,
  getNodeStatusTone,
} from './node-utils';

const nodesQueryKey = ['openflare', 'nodes'];

export function EdgeNodeDetail({ node }: { node: NodeItem }) {
  const t = useTranslations('nodes');
  const tc = useTranslations('common');
  const rt = useTranslations('runtime');
  const router = useRouter();
  const queryClient = useQueryClient();
  const [editorOpen, setEditorOpen] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const isQuarantined = node.status === 'quarantined';
  const isPending = node.status === 'pending';

  const saveMutation = useMutation({
    mutationFn: (payload: Parameters<typeof NodeService.updateNode>[1]) =>
      NodeService.updateNode(node.id, payload),
    onSuccess: async () => {
      toast.success(t('edge.toastUpdated'));
      setEditorOpen(false);
      await queryClient.invalidateQueries({ queryKey: nodesQueryKey });
    },
    onError: (error) => toast.error(getErrorMessage(error, t('requestFailed'))),
  });

  const upgradeMutation = useMutation({
    mutationFn: (
      payload: Parameters<typeof NodeService.requestAgentUpdate>[1],
    ) => NodeService.requestAgentUpdate(node.id, payload),
    onSuccess: async (updated) => {
      toast.success(t('edge.toastUpgrade', { tag: updated.update_tag }));
      setUpgradeOpen(false);
      await queryClient.invalidateQueries({ queryKey: nodesQueryKey });
    },
    onError: (error) => toast.error(getErrorMessage(error, t('requestFailed'))),
  });

  const restartMutation = useMutation({
    mutationFn: () => NodeService.requestEdgeRestart(node.id),
    onSuccess: async (updated) => {
      toast.success(t('edge.toastRestart', { name: updated.name }));
      await queryClient.invalidateQueries({ queryKey: nodesQueryKey });
    },
    onError: (error) => toast.error(getErrorMessage(error, t('requestFailed'))),
  });

  const deleteMutation = useMutation({
    mutationFn: () => NodeService.deleteNode(node.id),
    onSuccess: async () => {
      toast.success(t('edge.toastDeleted'));
      await queryClient.invalidateQueries({ queryKey: nodesQueryKey });
      router.push('/nodes');
    },
    onError: (error) => toast.error(getErrorMessage(error, t('requestFailed'))),
  });

  const handleRefresh = () => {
    void Promise.all([
      queryClient.invalidateQueries({ queryKey: nodesQueryKey }),
      queryClient.invalidateQueries({
        queryKey: nodeObservabilityKey(node.id),
      }),
      queryClient.invalidateQueries({
        queryKey: ['openflare', 'node-load-metrics', node.id],
      }),
      queryClient.invalidateQueries({
        queryKey: ['openflare', 'node-ping-records', node.id],
      }),
    ]);
  };

  if (isPending) {
    return (
      <>
        <PageContainer>
          <header className='flex flex-col gap-4'>
            <Button variant='ghost' size='sm' className='self-start' asChild>
              <Link href='/nodes'>
                <ArrowLeft data-icon='inline-start' />
                {t('backToList')}
              </Link>
            </Button>
            <PageHeader
              icon={Server}
              title={<span title={node.name}>{node.name}</span>}
              badge={
                <div className='flex flex-wrap items-center gap-2'>
                  <NodeStatusBadge label={rt('node_type_edge')} tone='info' />
                  <NodeStatusBadge
                    label={getNodeStatusLabel(node.status, t)}
                    tone={getNodeStatusTone(node.status)}
                  />
                  {node.owner_user_id === '0' ? (
                    <NodeStatusBadge label={t('unownedBadge')} tone='warning' />
                  ) : null}
                </div>
              }
              actions={
                <>
                  <Button
                    variant='outline'
                    size='sm'
                    data-testid='edge-node-pending-refresh'
                    onClick={handleRefresh}
                  >
                    <RefreshCw data-icon='inline-start' />
                    {t('refresh')}
                  </Button>
                  <Button
                    variant='outline'
                    size='sm'
                    data-testid='edge-node-pending-edit'
                    onClick={() => setEditorOpen(true)}
                  >
                    <Pencil data-icon='inline-start' />
                    {t('edit')}
                  </Button>
                  <Button
                    variant='outline'
                    size='sm'
                    data-testid='edge-node-pending-delete'
                    className='text-destructive hover:text-destructive'
                    onClick={() => setDeleteOpen(true)}
                  >
                    <Trash2 data-icon='inline-start' />
                    {t('delete')}
                  </Button>
                </>
              }
              className='sm:flex-col sm:items-start lg:flex-row'
            />
          </header>

          <div
            role='status'
            data-testid='edge-node-pending-banner'
            className='flex items-start gap-3 rounded-lg border border-dashed bg-muted/20 px-4 py-3.5'
          >
            <Clock className='mt-0.5 size-4 shrink-0 text-warning' />
            <div className='flex min-w-0 flex-col gap-0.5'>
              <p className='text-sm font-medium text-foreground'>
                {t('edge.pendingTitle')}
              </p>
              <p className='text-xs leading-relaxed text-muted-foreground'>
                {t('edge.pendingDesc')}
              </p>
            </div>
          </div>

          <InstallCommand node={node} />
        </PageContainer>

        <NodeEditorDialog
          open={editorOpen}
          node={node}
          submitting={saveMutation.isPending}
          onClose={() => setEditorOpen(false)}
          onSubmit={async (payload) => {
            await saveMutation.mutateAsync(payload);
          }}
        />
        <ConfirmDialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          title={t('deleteTitle')}
          description={t('deleteDesc', { name: node.name })}
          confirmLabel={
            deleteMutation.isPending ? t('deleting') : t('confirmDelete')
          }
          cancelLabel={tc('cancel')}
          loading={deleteMutation.isPending}
          onConfirm={() => deleteMutation.mutate()}
        />
      </>
    );
  }

  return (
    <>
      <NodeDetailShell
        icon={Server}
        title={node.name}
        typeLabel={rt('node_type_edge')}
        statusBadges={[
          {
            label: getNodeStatusLabel(node.status, t),
            tone: getNodeStatusTone(node.status),
          },
          {
            label: getEdgeStatusLabel(node.edge_status, t),
            tone: getEdgeStatusTone(node.edge_status),
          },
          ...(node.owner_user_id === '0'
            ? [{ label: t('unownedBadge'), tone: 'warning' as const }]
            : []),
        ]}
        actions={
          <>
            <Button variant='outline' size='sm' onClick={handleRefresh}>
              <RefreshCw data-icon='inline-start' />
              {t('refresh')}
            </Button>
            <Button
              variant='outline'
              size='sm'
              disabled={restartMutation.isPending || isQuarantined}
              onClick={() => restartMutation.mutate()}
            >
              <Power data-icon='inline-start' />
              {restartMutation.isPending
                ? t('dispatching')
                : t('edge.restartEdge')}
            </Button>
            <Button
              variant='outline'
              size='sm'
              disabled={isQuarantined}
              onClick={() => setUpgradeOpen(true)}
            >
              <Upload data-icon='inline-start' />
              {t('edge.upgrade')}
            </Button>
            <Button
              variant='secondary'
              size='sm'
              onClick={() => setEditorOpen(true)}
            >
              <Pencil data-icon='inline-start' />
              {t('edit')}
            </Button>
          </>
        }
        panels={{
          overview: (
            <div className='space-y-6'>
              <NodeHostResources nodeId={node.id} />
              <NodePingPanel nodeId={node.id} />
            </div>
          ),
          proxy: <EdgeNodeProxyTab node={node} />,
          tunnel: <EdgeNodeTunnelTab node={node} />,
          settings: <EdgeNodeSettingsTab node={node} />,
          logs: <NodeRuntimeLogs key={node.id} nodeId={node.id} />,
        }}
      />
      <NodeEditorDialog
        open={editorOpen}
        node={node}
        submitting={saveMutation.isPending}
        onClose={() => setEditorOpen(false)}
        onSubmit={async (payload) => {
          await saveMutation.mutateAsync(payload);
        }}
      />
      <AgentUpdateDialog
        open={upgradeOpen}
        node={node}
        submitting={upgradeMutation.isPending}
        onClose={() => setUpgradeOpen(false)}
        onConfirm={(release, channel) => {
          if (release?.tag_name) {
            upgradeMutation.mutate({ channel, tag_name: release.tag_name });
          }
        }}
      />
    </>
  );
}
