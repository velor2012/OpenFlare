'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Box, Check, ChevronDown, Copy, Terminal } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

import { useOpenFlareStatus } from '@/hooks/use-openflare-status';
import {
  buildEdgeInstallCommand,
  controllerChannel,
  defaultEdgeHttpListen,
  defaultEdgeInstallDir,
  defaultEdgeStateDir,
  defaultEdgeTlsListen,
  isValidEdgeListenAddr,
  type InstallChannel,
} from '@/lib/openflare/edge-install';
import { ErrorInline, LoadingState, Sensitive } from '@/components/common';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { copyTextToClipboard } from '@/lib/utils';
import type { NodeItem } from '@/lib/services/openflare';

import {
  buildComputeInstallCommand,
  buildEdgeDockerInstallCommand,
  defaultEdgeDockerContainerName,
  defaultEdgeDockerHttpPort,
  defaultEdgeDockerTlsPort,
  defaultEdgeDockerVolumeName,
  defaultOFCPeerListenPort,
  defaultTunnelIngressPort,
  getServerUrl,
} from './node-utils';

type DeployMethod = 'local' | 'docker';

interface AdvancedOptions {
  localHttpListen: string;
  localTlsListen: string;
  localHttp3Listen: string;
  dockerHttpPort: string;
  dockerTlsPort: string;
  dockerHttp3Port: string;
  tlsEnabled: boolean;
  http3Enabled: boolean;
  http3AdvertisePort: string;
  ofcPeerPort: string;
  tunnelIngressPort: string;
  installDir: string;
  stateDir: string;
  noService: boolean;
  containerName: string;
  volumeName: string;
}

const shellUnsafePattern = /[\s'"*?[\]{}$;`&|<>#]/;
const dockerNamePattern = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

function initialOptions(ofcPort: number, tunnelPort: number): AdvancedOptions {
  return {
    localHttpListen: '',
    localTlsListen: '',
    localHttp3Listen: '',
    dockerHttpPort: '',
    dockerTlsPort: '',
    dockerHttp3Port: '',
    tlsEnabled: true,
    http3Enabled: false,
    http3AdvertisePort: '',
    ofcPeerPort: String(ofcPort),
    tunnelIngressPort: String(tunnelPort),
    installDir: '',
    stateDir: '',
    noService: false,
    containerName: '',
    volumeName: '',
  };
}

function parsePort(raw: string, allowZero = false): number | null {
  const trimmed = raw.trim();
  if (!/^\d{1,5}$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value >= (allowZero ? 0 : 1) && value <= 65535 ? value : null;
}

function isValidServerUrl(value: string) {
  return /^https?:\/\/[^/\s]+/i.test(value);
}

function isValidAbsoluteDir(value: string) {
  const trimmed = value.trim();
  return (
    trimmed.startsWith('/') &&
    trimmed.length > 1 &&
    !shellUnsafePattern.test(trimmed)
  );
}

function isModified(value: string, fallback: string) {
  const trimmed = value.trim();
  return Boolean(trimmed) && trimmed !== fallback;
}

function OptionField({
  id,
  testId,
  label,
  aside,
  value,
  onChange,
  placeholder,
  error,
  type = 'text',
  min,
  max,
  disabled,
  tabular,
}: {
  id: string;
  testId: string;
  label: string;
  aside?: ReactNode;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string;
  type?: 'text' | 'number';
  min?: number;
  max?: number;
  disabled?: boolean;
  tabular?: boolean;
}) {
  return (
    <div className='flex min-w-0 flex-col gap-1.5'>
      <div className='flex items-center justify-between gap-2'>
        <Label htmlFor={id} className='text-xs text-muted-foreground'>
          {label}
        </Label>
        {aside}
      </div>
      <Input
        id={id}
        data-testid={testId}
        type={type}
        min={min}
        max={max}
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-invalid={Boolean(error)}
        className={`h-8 font-mono text-xs${tabular ? ' tabular-nums' : ''}`}
      />
      {error ? <p className='text-xs text-destructive'>{error}</p> : null}
    </div>
  );
}

export function InstallCommand({ node }: { node: NodeItem }) {
  const t = useTranslations('nodes.install');
  const tn = useTranslations('nodes');
  const isCompute = node.node_type === 'compute_node';
  const defaultOfcPort = node.ofc_peer_listen_port ?? defaultOFCPeerListenPort;
  const defaultTunnelPort =
    node.tunnel_ingress_port ?? defaultTunnelIngressPort;

  const [serverUrl, setServerUrl] = useState('');
  const [selectedChannel, setSelectedChannel] = useState<InstallChannel>();
  const [method, setMethod] = useState<DeployMethod>('local');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  // Keep mode-specific inputs in one state object so toggling preserves values.
  const [opts, setOpts] = useState<AdvancedOptions>(() =>
    initialOptions(defaultOfcPort, defaultTunnelPort),
  );
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const status = useOpenFlareStatus(!isCompute);
  const channel =
    selectedChannel ??
    (isCompute ? 'stable' : controllerChannel(status.data?.version));
  const activeMethod: DeployMethod = isCompute ? 'local' : method;
  const isDocker = activeMethod === 'docker';

  useEffect(() => {
    if (typeof window !== 'undefined' && !serverUrl) {
      setServerUrl(window.location.origin);
    }
  }, [serverUrl]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const updateOpt = <K extends keyof AdvancedOptions>(
    key: K,
    value: AdvancedOptions[K],
  ) => setOpts((prev) => ({ ...prev, [key]: value }));

  const normalizedServerUrl = getServerUrl(serverUrl);
  const serverUrlValid =
    normalizedServerUrl.length > 0 && isValidServerUrl(normalizedServerUrl);
  const waiting = !isCompute && !selectedChannel && !status.data;

  const errors = useMemo(() => {
    const next: Record<string, string> = {};
    if (serverUrl.trim() && !serverUrlValid) {
      next.serverUrl = t('serverUrlInvalid');
    }
    if (isCompute) return next;

    if (parsePort(opts.ofcPeerPort) === null) next.ofc = t('invalidPort');
    if (
      opts.http3AdvertisePort.trim() &&
      parsePort(opts.http3AdvertisePort) === null
    ) {
      next.http3Adv = t('invalidPort');
    }

    if (!isDocker) {
      if (
        opts.localHttpListen.trim() &&
        !isValidEdgeListenAddr(opts.localHttpListen)
      ) {
        next.http = t('invalidListenAddr');
      }
      if (
        opts.tlsEnabled &&
        opts.localTlsListen.trim() &&
        !isValidEdgeListenAddr(opts.localTlsListen)
      ) {
        next.tls = t('invalidListenAddr');
      }
      if (
        opts.tlsEnabled &&
        opts.http3Enabled &&
        opts.localHttp3Listen.trim() &&
        !isValidEdgeListenAddr(opts.localHttp3Listen)
      ) {
        next.http3Listen = t('invalidListenAddr');
      }
      if (opts.installDir.trim() && !isValidAbsoluteDir(opts.installDir)) {
        next.installDir = t('invalidAbsoluteDir');
      }
      if (opts.stateDir.trim() && !isValidAbsoluteDir(opts.stateDir)) {
        next.stateDir = t('invalidAbsoluteDir');
      }
    } else {
      if (
        opts.dockerHttpPort.trim() &&
        parsePort(opts.dockerHttpPort) === null
      ) {
        next.http = t('invalidPort');
      }
      if (
        opts.tlsEnabled &&
        opts.dockerTlsPort.trim() &&
        parsePort(opts.dockerTlsPort) === null
      ) {
        next.tls = t('invalidPort');
      }
      if (
        opts.tlsEnabled &&
        opts.http3Enabled &&
        opts.dockerHttp3Port.trim() &&
        parsePort(opts.dockerHttp3Port) === null
      ) {
        next.http3Listen = t('invalidPort');
      }
      if (
        opts.tunnelIngressPort.trim() &&
        parsePort(opts.tunnelIngressPort, true) === null
      ) {
        next.tunnel = t('invalidTunnelPort');
      }
      if (
        opts.containerName.trim() &&
        !dockerNamePattern.test(opts.containerName.trim())
      ) {
        next.containerName = t('invalidDockerName');
      }
      if (
        opts.volumeName.trim() &&
        !dockerNamePattern.test(opts.volumeName.trim())
      ) {
        next.volumeName = t('invalidDockerName');
      }
    }
    return next;
  }, [isCompute, isDocker, opts, serverUrl, serverUrlValid, t]);

  const hasValidationErrors = Object.keys(errors).length > 0;

  const overrideCount = useMemo(() => {
    if (isCompute) return 0;
    const checks = [
      opts.ofcPeerPort.trim() !== String(defaultOfcPort),
      !opts.tlsEnabled,
      opts.tlsEnabled && opts.http3Enabled,
      ...(isDocker
        ? [
            isModified(opts.dockerHttpPort, String(defaultEdgeDockerHttpPort)),
            opts.tlsEnabled &&
              isModified(opts.dockerTlsPort, String(defaultEdgeDockerTlsPort)),
            opts.tunnelIngressPort.trim() !== String(defaultTunnelPort),
            isModified(opts.containerName, defaultEdgeDockerContainerName),
            isModified(opts.volumeName, defaultEdgeDockerVolumeName),
          ]
        : [
            isModified(opts.localHttpListen, defaultEdgeHttpListen),
            opts.tlsEnabled &&
              isModified(opts.localTlsListen, defaultEdgeTlsListen),
            isModified(opts.installDir, defaultEdgeInstallDir),
            isModified(opts.stateDir, defaultEdgeStateDir),
            opts.noService,
          ]),
    ];
    return checks.filter(Boolean).length;
  }, [defaultOfcPort, defaultTunnelPort, isCompute, isDocker, opts]);

  const canDeploy =
    !waiting &&
    serverUrlValid &&
    Boolean(node.access_token) &&
    !hasValidationErrors;

  const command = useMemo(() => {
    if (!canDeploy || !node.access_token) return '';
    if (isCompute) {
      return buildComputeInstallCommand(
        normalizedServerUrl,
        node.access_token,
        channel === 'canary',
      );
    }
    const ofcPort = parsePort(opts.ofcPeerPort) ?? defaultOfcPort;
    const advPort = opts.http3AdvertisePort.trim()
      ? (parsePort(opts.http3AdvertisePort) ?? undefined)
      : undefined;

    if (!isDocker) {
      return buildEdgeInstallCommand(
        normalizedServerUrl,
        node.access_token,
        channel,
        {
          tokenType: 'node',
          ofcPeerPort: ofcPort,
          httpListen: opts.localHttpListen.trim() || undefined,
          tlsListen: opts.tlsEnabled
            ? opts.localTlsListen.trim() || undefined
            : 'none',
          http3Listen:
            opts.tlsEnabled && opts.http3Enabled
              ? opts.localHttp3Listen.trim() || defaultEdgeTlsListen
              : undefined,
          http3AdvertisePort:
            opts.tlsEnabled && opts.http3Enabled ? advPort : undefined,
          installDir: opts.installDir.trim() || undefined,
          stateDir: opts.stateDir.trim() || undefined,
          noService: opts.noService,
        },
      );
    }

    const tunnelPort = opts.tunnelIngressPort.trim()
      ? (parsePort(opts.tunnelIngressPort, true) ?? 0)
      : defaultTunnelPort;
    return buildEdgeDockerInstallCommand(
      normalizedServerUrl,
      node.access_token,
      channel,
      ofcPort,
      tunnelPort,
      {
        httpPort:
          (opts.dockerHttpPort.trim()
            ? parsePort(opts.dockerHttpPort)
            : null) ?? defaultEdgeDockerHttpPort,
        tlsPort: !opts.tlsEnabled
          ? null
          : ((opts.dockerTlsPort.trim()
              ? parsePort(opts.dockerTlsPort)
              : null) ?? defaultEdgeDockerTlsPort),
        http3Port:
          opts.tlsEnabled && opts.http3Enabled
            ? ((opts.dockerHttp3Port.trim()
                ? parsePort(opts.dockerHttp3Port)
                : null) ?? defaultEdgeDockerTlsPort)
            : undefined,
        http3AdvertisePort:
          opts.tlsEnabled && opts.http3Enabled ? advPort : undefined,
        containerName: opts.containerName.trim() || undefined,
        volumeName: opts.volumeName.trim() || undefined,
      },
    );
  }, [
    canDeploy,
    channel,
    defaultOfcPort,
    defaultTunnelPort,
    isCompute,
    isDocker,
    node.access_token,
    normalizedServerUrl,
    opts,
  ]);

  const handleCopy = async () => {
    if (!command) return;
    if (!(await copyTextToClipboard(command))) {
      toast.error(t('copyFailed'));
      return;
    }
    setCopied(true);
    toast.success(isDocker ? t('copiedDocker') : t('copiedScript'));
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
  };

  const envLabel = isCompute
    ? 'bash · linux (compute)'
    : isDocker
      ? 'docker · container'
      : 'bash · linux';

  return (
    <Card className='border-dashed shadow-none'>
      <CardHeader className='flex flex-col gap-3 border-b border-dashed pb-4 sm:flex-row sm:items-start sm:justify-between'>
        <div className='flex min-w-0 flex-col gap-1'>
          <CardTitle className='text-base font-semibold'>
            {t(isCompute ? 'computeTitle' : 'edgeTitle')}
          </CardTitle>
          <CardDescription>
            {t(isCompute ? 'computeDesc' : 'edgeDesc')}
          </CardDescription>
        </div>
        <dl className='flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 text-xs'>
          <div className='flex min-w-0 items-center gap-1.5'>
            <dt className='text-muted-foreground'>{t('nodeId')}</dt>
            <dd className='font-mono font-medium wrap-anywhere'>
              {node.node_id}
            </dd>
          </div>
          <div className='flex min-w-0 items-center gap-1.5'>
            <dt className='text-muted-foreground'>
              {t(isCompute ? 'computeToken' : 'agentToken')}
            </dt>
            <dd className='font-mono font-medium wrap-anywhere'>
              <Sensitive fallback={tn('na')}>{node.access_token}</Sensitive>
            </dd>
          </div>
        </dl>
      </CardHeader>

      <CardContent className='flex flex-col gap-5 pt-5'>
        <div className={isCompute ? 'grid gap-4' : 'grid gap-4 sm:grid-cols-2'}>
          {!isCompute ? (
            <div className='flex min-w-0 flex-col gap-2'>
              <Label id='node-install-method-label'>{t('methodLabel')}</Label>
              <ToggleGroup
                type='single'
                variant='outline'
                size='sm'
                value={method}
                aria-labelledby='node-install-method-label'
                className='w-full'
                onValueChange={(value) => {
                  if (value === 'local' || value === 'docker') setMethod(value);
                }}
              >
                <ToggleGroupItem
                  value='local'
                  data-testid='node-install-method-local'
                  className='flex-1 gap-1.5'
                >
                  <Terminal className='size-3.5' />
                  {t('methodLocal')}
                </ToggleGroupItem>
                <ToggleGroupItem
                  value='docker'
                  data-testid='node-install-method-docker'
                  className='flex-1 gap-1.5'
                >
                  <Box className='size-3.5' />
                  {t('methodDocker')}
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
          ) : null}

          <div className='flex min-w-0 flex-col gap-2'>
            <Label id='node-install-version-label'>
              {t('deploymentVersion')}
            </Label>
            <ToggleGroup
              type='single'
              variant='outline'
              size='sm'
              value={waiting ? '' : channel}
              disabled={status.isLoading && !isCompute}
              aria-labelledby='node-install-version-label'
              className='w-full'
              onValueChange={(value) => {
                if (value === 'stable' || value === 'canary') {
                  setSelectedChannel(value);
                }
              }}
            >
              <ToggleGroupItem
                value='stable'
                data-testid='node-install-stable'
                className='flex-1'
              >
                {t('stableVersion')}
              </ToggleGroupItem>
              <ToggleGroupItem
                value='canary'
                data-testid='node-install-canary'
                className='flex-1'
              >
                {t('canaryVersion')}
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>

        <div className='flex min-w-0 flex-col gap-2'>
          <Label htmlFor='node-install-server-url'>{t('serverUrl')}</Label>
          <Input
            id='node-install-server-url'
            data-testid='node-install-server-url'
            value={serverUrl}
            onChange={(event) => setServerUrl(event.target.value)}
            placeholder='https://openflare.example.com'
            aria-invalid={Boolean(errors.serverUrl)}
            className='font-mono text-xs'
          />
          {errors.serverUrl ? (
            <p className='text-xs text-destructive'>{errors.serverUrl}</p>
          ) : null}
        </div>

        {!isCompute ? (
          <Collapsible
            open={advancedOpen}
            onOpenChange={setAdvancedOpen}
            className='border-t border-dashed pt-3.5'
          >
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <CollapsibleTrigger
                type='button'
                data-testid='node-install-advanced-toggle'
                className='inline-flex items-center gap-1.5 rounded py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50'
              >
                <ChevronDown
                  className={`size-3.5 transition-transform ${advancedOpen ? 'rotate-180' : ''}`}
                />
                <span>{t('moreOptions')}</span>
                <span className='font-normal text-muted-foreground'>
                  {t(
                    isDocker
                      ? 'moreOptionsDockerSummary'
                      : 'moreOptionsLocalSummary',
                  )}
                </span>
              </CollapsibleTrigger>

              {overrideCount > 0 ? (
                <div className='flex items-center gap-2 text-xs'>
                  <span
                    data-testid='node-install-override-count'
                    className='font-medium text-primary tabular-nums'
                  >
                    {t('modifiedCount', { count: overrideCount })}
                  </span>
                  <button
                    type='button'
                    data-testid='node-install-reset-defaults'
                    onClick={() =>
                      setOpts(initialOptions(defaultOfcPort, defaultTunnelPort))
                    }
                    className='text-muted-foreground underline underline-offset-2 hover:text-foreground'
                  >
                    {t('resetDefaults')}
                  </button>
                </div>
              ) : null}
            </div>

            <CollapsibleContent className='pt-4'>
              <div className='flex flex-col gap-5'>
                <div className='flex flex-col gap-3'>
                  <div className='flex flex-wrap items-center justify-between gap-2'>
                    <h3 className='text-xs font-medium text-foreground'>
                      {t('portsTitle')}
                    </h3>
                    <span className='text-xs text-muted-foreground'>
                      {t('portsDefaultHint')}
                    </span>
                  </div>

                  <div className='grid gap-3 sm:grid-cols-2'>
                    <OptionField
                      id='node-install-http-listen'
                      testId='node-install-http-listen'
                      label={t(
                        isDocker ? 'dockerHttpPortLabel' : 'httpListenLabel',
                      )}
                      value={
                        isDocker ? opts.dockerHttpPort : opts.localHttpListen
                      }
                      onChange={(value) =>
                        updateOpt(
                          isDocker ? 'dockerHttpPort' : 'localHttpListen',
                          value,
                        )
                      }
                      placeholder={
                        isDocker
                          ? String(defaultEdgeDockerHttpPort)
                          : defaultEdgeHttpListen
                      }
                      error={errors.http}
                      tabular
                    />

                    <OptionField
                      id='node-install-tls-listen'
                      testId='node-install-tls-listen'
                      label={t(
                        isDocker ? 'dockerTlsPortLabel' : 'tlsListenLabel',
                      )}
                      aside={
                        <label className='inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground select-none'>
                          <Checkbox
                            data-testid='node-install-tls-enabled'
                            checked={opts.tlsEnabled}
                            onCheckedChange={(checked) => {
                              const next = checked === true;
                              setOpts((prev) => ({
                                ...prev,
                                tlsEnabled: next,
                                http3Enabled: next ? prev.http3Enabled : false,
                              }));
                            }}
                          />
                          <span>{t('tlsEnabled')}</span>
                        </label>
                      }
                      disabled={!opts.tlsEnabled}
                      value={
                        isDocker ? opts.dockerTlsPort : opts.localTlsListen
                      }
                      onChange={(value) =>
                        updateOpt(
                          isDocker ? 'dockerTlsPort' : 'localTlsListen',
                          value,
                        )
                      }
                      placeholder={
                        isDocker
                          ? String(defaultEdgeDockerTlsPort)
                          : defaultEdgeTlsListen
                      }
                      error={errors.tls}
                      tabular
                    />

                    <OptionField
                      id='node-install-ofc-port'
                      testId='node-install-ofc-port'
                      type='number'
                      min={1}
                      max={65535}
                      label={t('ofcPeerPortLabel')}
                      value={opts.ofcPeerPort}
                      onChange={(value) => updateOpt('ofcPeerPort', value)}
                      error={errors.ofc}
                      tabular
                    />

                    {isDocker ? (
                      <OptionField
                        id='node-install-tunnel-port'
                        testId='node-install-tunnel-port'
                        type='number'
                        min={0}
                        max={65535}
                        label={t('tunnelIngressPortLabel')}
                        value={opts.tunnelIngressPort}
                        onChange={(value) =>
                          updateOpt('tunnelIngressPort', value)
                        }
                        placeholder={t('tunnelIngressPortPlaceholder')}
                        error={errors.tunnel}
                        tabular
                      />
                    ) : null}

                    <div className='flex flex-col gap-2 pt-1 sm:col-span-2'>
                      <div className='flex flex-wrap items-center justify-between gap-2'>
                        <label className='inline-flex cursor-pointer items-center gap-2 text-xs text-foreground select-none'>
                          <Checkbox
                            data-testid='node-install-http3-enabled'
                            disabled={!opts.tlsEnabled}
                            checked={opts.tlsEnabled && opts.http3Enabled}
                            onCheckedChange={(checked) =>
                              updateOpt('http3Enabled', checked === true)
                            }
                          />
                          <span>{t('http3Enable')}</span>
                        </label>
                        {!opts.tlsEnabled ? (
                          <span className='text-xs text-warning'>
                            {t('http3RequiresTls')}
                          </span>
                        ) : null}
                      </div>

                      {opts.tlsEnabled && opts.http3Enabled ? (
                        <div className='grid gap-3 pt-1 sm:grid-cols-2'>
                          <OptionField
                            id='node-install-http3-listen'
                            testId='node-install-http3-listen'
                            label={t(
                              isDocker
                                ? 'dockerHttp3PortLabel'
                                : 'http3ListenLabel',
                            )}
                            value={
                              isDocker
                                ? opts.dockerHttp3Port
                                : opts.localHttp3Listen
                            }
                            onChange={(value) =>
                              updateOpt(
                                isDocker
                                  ? 'dockerHttp3Port'
                                  : 'localHttp3Listen',
                                value,
                              )
                            }
                            placeholder={
                              isDocker
                                ? String(defaultEdgeDockerTlsPort)
                                : defaultEdgeTlsListen
                            }
                            error={errors.http3Listen}
                            tabular
                          />
                          <OptionField
                            id='node-install-http3-adv-port'
                            testId='node-install-http3-adv-port'
                            type='number'
                            min={1}
                            max={65535}
                            label={t('http3AdvertisePortLabel')}
                            value={opts.http3AdvertisePort}
                            onChange={(value) =>
                              updateOpt('http3AdvertisePort', value)
                            }
                            placeholder={t('http3AdvertisePortPlaceholder')}
                            error={errors.http3Adv}
                            tabular
                          />
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className='flex flex-col gap-3 border-t border-dashed pt-4'>
                  <h3 className='text-xs font-medium text-foreground'>
                    {t(isDocker ? 'runtimeDockerTitle' : 'runtimeLocalTitle')}
                  </h3>

                  {!isDocker ? (
                    <div className='flex flex-col gap-3'>
                      <div className='grid gap-3 sm:grid-cols-2'>
                        <OptionField
                          id='node-install-dir'
                          testId='node-install-dir'
                          label={t('installDirLabel')}
                          value={opts.installDir}
                          onChange={(value) => updateOpt('installDir', value)}
                          placeholder={defaultEdgeInstallDir}
                          error={errors.installDir}
                        />
                        <OptionField
                          id='node-install-state-dir'
                          testId='node-install-state-dir'
                          label={t('stateDirLabel')}
                          value={opts.stateDir}
                          onChange={(value) => updateOpt('stateDir', value)}
                          placeholder={defaultEdgeStateDir}
                          error={errors.stateDir}
                        />
                      </div>
                      <label className='inline-flex cursor-pointer items-center gap-2 text-xs text-foreground select-none'>
                        <Checkbox
                          data-testid='node-install-no-service'
                          checked={opts.noService}
                          onCheckedChange={(checked) =>
                            updateOpt('noService', checked === true)
                          }
                        />
                        <span>{t('noServiceLabel')}</span>
                      </label>
                    </div>
                  ) : (
                    <div className='grid gap-3 sm:grid-cols-2'>
                      <OptionField
                        id='node-install-container-name'
                        testId='node-install-container-name'
                        label={t('containerNameLabel')}
                        value={opts.containerName}
                        onChange={(value) => updateOpt('containerName', value)}
                        placeholder={defaultEdgeDockerContainerName}
                        error={errors.containerName}
                      />
                      <OptionField
                        id='node-install-volume-name'
                        testId='node-install-volume-name'
                        label={t('volumeNameLabel')}
                        value={opts.volumeName}
                        onChange={(value) => updateOpt('volumeName', value)}
                        placeholder={defaultEdgeDockerVolumeName}
                        error={errors.volumeName}
                      />
                    </div>
                  )}
                </div>
              </div>
            </CollapsibleContent>
          </Collapsible>
        ) : null}

        <div className='flex min-w-0 flex-col gap-2'>
          {!node.access_token ? (
            <p className='rounded-lg border border-dashed bg-muted/20 px-4 py-6 text-center text-xs text-muted-foreground'>
              {t('noToken')}
            </p>
          ) : !normalizedServerUrl ? (
            <p className='rounded-lg border border-dashed bg-muted/20 px-4 py-6 text-center text-xs text-muted-foreground'>
              {t('needServerUrl')}
            </p>
          ) : waiting ? (
            status.isError ? (
              <ErrorInline
                message={status.error.message}
                onRetry={() => void status.refetch()}
              />
            ) : (
              <LoadingState iconSize='sm' />
            )
          ) : hasValidationErrors ? (
            <p className='rounded-lg border border-dashed bg-muted/20 px-4 py-6 text-center text-xs text-muted-foreground'>
              {t('fixValidation')}
            </p>
          ) : (
            <div className='relative overflow-hidden rounded-lg border border-dashed bg-muted/20'>
              <div className='flex items-center justify-between gap-2 border-b border-dashed px-3.5 py-2'>
                <div className='flex min-w-0 items-center gap-2 text-xs'>
                  <span className='font-mono text-muted-foreground'>
                    {envLabel}
                  </span>
                  {overrideCount > 0 ? (
                    <span className='text-primary'>{`· ${t('customParams')}`}</span>
                  ) : null}
                </div>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type='button'
                      variant='ghost'
                      size='icon'
                      data-testid='node-install-copy'
                      aria-label={t('copyCommand')}
                      onClick={() => void handleCopy()}
                      className='size-7 text-muted-foreground hover:text-foreground'
                    >
                      {copied ? (
                        <Check className='size-3.5 text-success' />
                      ) : (
                        <Copy className='size-3.5' />
                      )}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{t('copyCommand')}</TooltipContent>
                </Tooltip>
              </div>
              <pre className='overflow-x-auto p-3.5 font-mono text-xs leading-6 whitespace-pre-wrap wrap-anywhere'>
                <Sensitive>{command}</Sensitive>
              </pre>
            </div>
          )}

          <p className='text-xs leading-relaxed text-muted-foreground'>
            {t(
              isCompute
                ? 'computeScriptHint'
                : isDocker
                  ? 'edgeDockerHint'
                  : 'edgeScriptHint',
            )}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
