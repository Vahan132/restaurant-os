import { buildHubBundle } from './hub-bundle.builder';

describe('buildHubBundle (EDGE-UPDATE-1)', () => {
  const input = {
    organizationId: 'o',
    restaurantId: 'r',
    branchId: 'b',
    nodeId: 'n',
    nodeToken: 't',
    cloudUrl: 'https://x/res/api',
    dbPassword: 'p',
    jwtAccess: 'a',
    jwtRefresh: 'a',
    platformAccess: 'a',
    platformRefresh: 'a',
    consumerAccess: 'a',
    consumerRefresh: 'a',
    posDeviceSecret: 'pos-secret-0123456789',
    kdsDeviceSecret: 'kds-secret-0123456789',
  };
  const files = buildHubBundle(input);
  const byPath = Object.fromEntries(files.map((f) => [f.path, f.content]));

  it('ships run + update scripts for both OSes', () => {
    expect(Object.keys(byPath).sort()).toEqual(
      ['.env.edge', 'run.cmd', 'run.sh', 'update.cmd', 'update.sh'].sort(),
    );
  });

  it('run and update scripts PULL before up (re-running = update)', () => {
    for (const p of ['run.cmd', 'run.sh', 'update.cmd', 'update.sh']) {
      const c = byPath[p] ?? '';
      expect(c.indexOf(' pull')).toBeGreaterThan(-1);
      expect(c.indexOf(' pull')).toBeLessThan(c.indexOf(' up -d'));
    }
  });

  it('follows the develop channel and no longer forces the FILE fiscal backend', () => {
    const env = byPath['.env.edge'] ?? '';
    expect(env).toContain('EDGE_IMAGE_TAG=develop');
    expect(env).toContain('EDGE_AUTO_UPDATE=true');
    expect(env).not.toContain('FISCAL_CONFIG_BACKEND=FILE');
    expect(env).toContain('EDGE_POS_DEVICE_SECRET=pos-secret-0123456789');
  });

  describe('native setup (HUB-NATIVE, Windows without Docker)', () => {
    const native = Object.fromEntries(
      buildHubBundle({ ...input, setup: 'native' }).map((f) => [f.path, f.content]),
    );

    it('is one installer plus the same pre-paired settings', () => {
      expect(Object.keys(native).sort()).toEqual(['.env.edge', 'install.cmd']);
      expect(native['.env.edge']).toBe(byPath['.env.edge']);
    });

    it('the installer needs no Docker, forces TLS 1.2 and runs the hub installer', () => {
      const cmd = native['install.cmd'] ?? '';
      expect(cmd).not.toMatch(/docker (compose|image)|where docker/);
      expect(cmd).toContain('Tls12');
      expect(cmd).toContain(
        'https://raw.githubusercontent.com/Vahan132/restaurant-os-hub/main/install-hub-native.ps1',
      );
      expect(cmd).toContain('-File "%~dp0install-hub-native.ps1"');
      // cmd.exe: CRLF line ends, and no ( ) blocks around the PowerShell one-liner.
      expect(cmd.split('\r\n').length).toBeGreaterThan(10);
      expect(cmd).not.toMatch(/^\s*(if|for)\b.*\($/m);
    });

    it('falls back to an installer already in the folder when the download fails', () => {
      const cmd = native['install.cmd'] ?? '';
      expect(cmd.indexOf(':nodownload')).toBeGreaterThan(cmd.indexOf('if errorlevel 1 goto nodownload'));
      expect(cmd).toContain('if exist "install-hub-native.ps1" goto run');
    });
  });
});
