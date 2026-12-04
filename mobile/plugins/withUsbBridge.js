const fs = require('node:fs/promises');
const path = require('node:path');
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const networkConfig = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="false">127.0.0.1</domain>
  </domain-config>
</network-security-config>
`;

module.exports = function withUsbBridge(config) {
  config = withAndroidManifest(config, result => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(result.modResults);
    app.$['android:networkSecurityConfig'] = '@xml/phonedeck_network_security';
    return result;
  });

  return withDangerousMod(config, ['android', async result => {
    const resources = path.join(result.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'xml');
    await fs.mkdir(resources, { recursive: true });
    await fs.writeFile(path.join(resources, 'phonedeck_network_security.xml'), networkConfig);
    return result;
  }]);
};
