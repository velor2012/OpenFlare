export type InstallChannel = 'stable' | 'canary';

export const defaultEdgeHttpListen = '0.0.0.0:80';
export const defaultEdgeTlsListen = '0.0.0.0:443';
export const defaultEdgeInstallDir = '/opt/openflare-edge';
export const defaultEdgeStateDir = '/var/lib/openflare-edge';

export interface EdgeInstallOverrides {
  httpListen?: string;
  tlsListen?: string;
  http3Listen?: string;
  http3AdvertisePort?: number;
  installDir?: string;
  stateDir?: string;
  noService?: boolean;
}

export function controllerChannel(version?: string): InstallChannel {
  const label = version?.trim().toLowerCase() ?? '';
  // Use the same preview channel as Edge auto-updates for prerelease controllers.
  return label === 'dev' ||
    label === 'canary' ||
    /^v?\d+\.\d+\.\d+-[a-z0-9]/.test(label)
    ? 'canary'
    : 'stable';
}

export function quoteShellArgument(value: string) {
  return "'" + value.replaceAll("'", "'\\''") + "'";
}

export function isValidEdgeListenAddr(value: string) {
  const match = value
    .trim()
    .match(/^([0-9.]+|\[[0-9a-fA-F:.]+\]):([0-9]{1,5})$/);
  if (!match) return false;
  const port = Number(match[2]);
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

export function buildEdgeInstallCommand(
  serverUrl: string,
  token: string,
  channel: InstallChannel,
  options:
    | ({ tokenType: 'node'; ofcPeerPort: number } & EdgeInstallOverrides)
    | { tokenType: 'discovery' },
) {
  const extra: string[] = [];
  if (options.tokenType === 'node') {
    const httpListen = options.httpListen?.trim();
    if (httpListen && httpListen !== defaultEdgeHttpListen) {
      extra.push(`  --http-listen ${quoteShellArgument(httpListen)} \\`);
    }
    const tlsListen = options.tlsListen?.trim();
    if (tlsListen === 'none') {
      extra.push('  --tls-listen none \\');
    } else if (tlsListen && tlsListen !== defaultEdgeTlsListen) {
      extra.push(`  --tls-listen ${quoteShellArgument(tlsListen)} \\`);
    }
    const http3Listen = options.http3Listen?.trim();
    if (tlsListen !== 'none' && http3Listen) {
      extra.push(`  --http3-listen ${quoteShellArgument(http3Listen)} \\`);
      if (options.http3AdvertisePort && options.http3AdvertisePort > 0) {
        extra.push(`  --http3-advertise-port ${options.http3AdvertisePort} \\`);
      }
    }
    extra.push(`  --ofc-peer-port ${options.ofcPeerPort} \\`);
    const installDir = options.installDir?.trim();
    if (installDir && installDir !== defaultEdgeInstallDir) {
      extra.push(`  --install-dir ${quoteShellArgument(installDir)} \\`);
    }
    const stateDir = options.stateDir?.trim();
    if (stateDir && stateDir !== defaultEdgeStateDir) {
      extra.push(`  --state-dir ${quoteShellArgument(stateDir)} \\`);
    }
    if (options.noService) {
      extra.push('  --no-service \\');
    }
  }
  return [
    'curl -fsSL https://raw.githubusercontent.com/Rain-kl/OpenFlare/main/scripts/install-openflare-edge.sh -o install-openflare-edge.sh && \\',
    `sudo bash install-openflare-edge.sh${channel === 'canary' ? ' canary' : ''} \\`,
    `  --server-url ${quoteShellArgument(serverUrl)} \\`,
    ...extra,
    `  --token-type ${options.tokenType} \\`,
    `  --token ${quoteShellArgument(token)}`,
  ].join('\n');
}
