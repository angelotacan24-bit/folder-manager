import type { WorkspaceFile } from '../types/workspace';

const WEBWISE_CSS = `body {
    background-color: burlywood;
    color: white;
    font-family: 'Times New Roman', Times, sans-serif;
    font-size: 18px;
    text-align: center;
    line-height: 1.6;
    margin: 0;
}

header {
    background-color: blueviolet;
    color: white;
    text-align: center;
    padding: 25px 15px;
}

header h1 {
    font-size: 42px;
    margin: 0;
}

header h2 {
    margin: 5px 0;
}

.series {
    font-size: 14px;
    margin-bottom: 0;
}

main {
    max-width: 1000px;
    margin: 0 auto;
    padding: 10px;
}

section {
    background-color: blueviolet;
    margin: 20px 0;
    padding: 20px;
    border: 0px solid white;
    border-radius: 8px;
}

h2 {
    color: white;
    margin-top: 0;
}

h3 {
    color: white;
}

p {
    margin: 12px 0;
}

ul, ol {
    text-align: left;
    max-width: 800px;
    margin: 0 auto;
    padding-left: 30px;
}

li {
    margin: 8px 0;
}

.campaign {
    background-color: blueviolet;
    color: white;
    text-align: center;
    padding: 25px;
}

.campaign-picture {
    width: 1000px;
    max-width: 100%;
    height: auto;
    display: block;
    margin: 20px auto 0;
    border: 2px solid white;
    border-radius: 8px;
}

.practice-list {
    display: flex;
    gap: 20px;
    text-align: left;
}

.practice {
    flex: 1;
    border: 1px solid white;
    border-radius: 6px;
    padding: 15px;
}

.practice h3 {
    text-align: center;
}

a {
    color: white;
}

.credit {
    font-size: 14px;
}

footer {
    background-color: blueviolet;
    color: white;
    text-align: center;
    padding: 15px;
    font-size: 15px;
}

@media (max-width: 600px) {
    body {
        font-size: 16px;
    }

    header h1 {
        font-size: 32px;
    }

    .practice-list {
        flex-direction: column;
    }

    section {
        padding: 15px;
    }
}`;

const WEBWISE_COMBINED_PORTAL_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>WebWise - Group 8 IoT Campaign</title>
    <style data-portal-css="style.css">
${WEBWISE_CSS}
    </style>
</head>
<body>
    <header>
        <h1>WEBWISE</h1>
        <h2>Internet of Things (IoT)</h2>
        <p>Connect Smart, Live Smart, Stay Safe!</p>
        <p class="series">Responsible Internet Use Campaign | Group 8</p>
    </header>

    <main>
        <section id="about">
            <h2>About the Topic: What is IoT?</h2>
            <p>The Internet of Things (IoT) is a network of physical objects connected to the internet. These devices use sensors, software, and network connections to collect and share information.</p>
            <p>IoT is important because it helps people monitor things, automate tasks, and control devices remotely. Young internet users should understand it so they can enjoy its benefits while protecting their privacy and security.</p>
            <img src="https://4ir.co.za/wp-content/uploads/2025/12/generated_image_6949764623cd0.jpg" alt="Illustration of connected Internet of Things devices" class="campaign-picture">
        </section>

        <section id="concepts">
            <h2>Key Concepts</h2>
            <ul>
                <li><b>Smart Device:</b> A physical object that can connect to a network and perform digital tasks.</li>
                <li><b>Sensor:</b> A component that collects information, such as temperature, movement, or light.</li>
                <li><b>Connectivity:</b> The connection that lets devices send and receive information.</li>
                <li><b>Automation:</b> Using technology to perform tasks with little or no manual effort.</li>
                <li><b>Data:</b> Information collected and used by connected devices.</li>
            </ul>
        </section>

        <section id="examples">
            <h2>Real-Life Examples</h2>
            <ul>
                <li><b>Smartwatch:</b> Tracks steps and can monitor heart rate.</li>
                <li><b>Smart CCTV camera:</b> Lets users check their home through a connected app.</li>
                <li><b>Smart lights:</b> Can be turned on or off using a phone or schedule.</li>
                <li><b>Smart air conditioner:</b> Allows users to adjust room temperature remotely.</li>
            </ul>
        </section>

        <section id="how-it-works">
            <h2>How IoT Devices Work</h2>
            <ol>
                <li>Collect data using sensors.</li>
                <li>Send information through a network.</li>
                <li>Process the collected data.</li>
                <li>Perform an action or send an alert.</li>
            </ol>
        </section>

        <section id="benefits">
            <h2>Benefits of IoT</h2>
            <ul>
                <li><b>Monitoring:</b> Tracks health, security, and temperature.</li>
                <li><b>Automation:</b> Performs tasks automatically.</li>
                <li><b>Convenience:</b> Allows remote control of devices.</li>
                <li><b>Better decisions:</b> Helps people use collected data.</li>
                <li><b>Energy saving:</b> Can reduce unnecessary electricity use.</li>
            </ul>
        </section>

        <section id="risks">
            <h2>Do's and Don'ts: Use IoT Responsibly</h2>
            <div class="practice-list">
                <div class="practice">
                    <h3>DO</h3>
                    <ul>
                        <li>Use strong and unique passwords.</li>
                        <li>Change default passwords.</li>
                        <li>Keep device software updated.</li>
                        <li>Use secure Wi-Fi networks.</li>
                        <li>Check what information a device collects.</li>
                    </ul>
                </div>
                <div class="practice">
                    <h3>DON'T</h3>
                    <ul>
                        <li>Share passwords with other people.</li>
                        <li>Leave devices with default passwords.</li>
                        <li>Connect to unknown or suspicious networks.</li>
                        <li>Ignore software updates.</li>
                        <li>Share private information without checking privacy settings.</li>
                    </ul>
                </div>
            </div>
        </section>

        <section id="scenario">
            <h2>Application Scenario</h2>
            <p><b>Situation:</b> A student uses a smart air conditioner controlled by a mobile app.The student creates a strong,unique password and waits until using a trusted network before managing the device.</p>
            <p><b>Lesson:</b> IoT makes life more convenient, but users must protect their devices and personal information.</p>
        </section>

        <section class="campaign" id="call-to-action">
            <h2>Think Before You Connect!</h2>
            <p>Protect your privacy. Secure your devices. Use technology responsibly.</p>
            <h3>Connect Smart, Live Smart, Stay Safe!</h3>
        </section>

        <section id="references">
            <h2>References
            </h2>
            <p><a href="https://doi.org/10.1016/j.comnet.2010.05.010" target="_blank" rel="noopener">Atzori, L., Iera, A., & Morabito, G. (2010). The Internet of Things: A Survey.</a></p>
            <p><a href="https://www.ibm.com/think/topics/internet-of-things" target="_blank" rel="noopener">IBM – What is the Internet of Things?</a></p>
            <p><a href="https://www.cisco.com/site/us/en/learn/topics/internet-of-things/what-is-iot.html" target="_blank" rel="noopener">Cisco – What is the Internet of Things?</a></p>
        </section>
    </main>

    <footer>
        <p><b>WebWise Campaign | Group 8</b></p>
        <p>IT111 - Introduction to Computing</p>
        <p>USTP Oroquieta Campus</p>
        <p>Group Members: Arjhon Dipolog, Jemmanuel Salibay, Ronelio Saluta, Angelo Tac-an</p>
    </footer>
</body>
</html>
`;

const COMBINED_PORTAL_BYTES = new TextEncoder().encode(WEBWISE_COMBINED_PORTAL_HTML).length;

export const IT111_BUILT_IN_FILES: WorkspaceFile[] = [
  {
    id: 801,
    file_name: 'WebWise_IoT_Portal.html',
    file_type: 'web',
    language: 'html',
    subject: 'IT111',
    file_size: COMBINED_PORTAL_BYTES,
    mime_type: 'text/html',
    source_device: 'Built-in IT111',
    content: WEBWISE_COMBINED_PORTAL_HTML,
    created_at: '2026-10-15T08:00:00.000Z',
    updated_at: '2026-10-15T08:00:00.000Z',
    isBuiltIn: true,
    isReadOnly: true,
    isPortal: true,
    portalTitle: 'WebWise - Group 8 IoT Campaign',
    portalSubtitle: 'Responsible Internet Use Campaign | Group 8',
    portalDescription: 'Combined HTML + CSS Gateway Portal (index.html + style.css)',
    linkedCssName: 'style.css',
  },
  {
    id: 803,
    file_name: 'Dipolog_Salibay_Saluta_Tac-an_IT111_GROUP_8.pdf',
    file_type: 'pdf',
    language: 'pdf',
    subject: 'IT111',
    file_size: 159073,
    mime_type: 'application/pdf',
    source_device: 'Built-in IT111',
    content: '',
    assetUrl: '/assets/aistudio/Dipolog_Salibay_Saluta_Tac-an_IT111_GROUP_8_ffe33094.pdf',
    created_at: '2026-10-15T08:05:00.000Z',
    updated_at: '2026-10-15T08:05:00.000Z',
    isBuiltIn: true,
    isReadOnly: true,
  },
  {
    id: 804,
    file_name: 'G-8_Internet_of_Things.pdf',
    file_type: 'pdf',
    language: 'pdf',
    subject: 'IT111',
    file_size: 21197888,
    mime_type: 'application/pdf',
    source_device: 'Built-in IT111',
    content: '',
    assetUrl: '/assets/aistudio/G-8_Internet_of_Things_8bc42347.pdf',
    created_at: '2026-10-15T08:10:00.000Z',
    updated_at: '2026-10-15T08:10:00.000Z',
    isBuiltIn: true,
    isReadOnly: true,
  },
];

export const IT111_BUILT_IN_IDS = new Set<number>(IT111_BUILT_IN_FILES.map((f) => f.id));

const LEGACY_REMOVED_BUILTIN_IDS = new Set<number>([802]);

const LEGACY_REMOVED_BUILTIN_SOURCES = new Set([
  'Built-in Portal',
  'Built-in Attachment',
  'Built-in Activity',
  'Built-in System',
]);

/**
 * Keeps user-created/uploaded files intact, strips old removed built-in files (including legacy separate style.css #802),
 * and always guarantees the 3 undeleteable IT111 built-in files exist and stay locked.
 */
export function reconcileIT111BuiltIns(rawFiles: WorkspaceFile[]): {
  files: WorkspaceFile[];
  changed: boolean;
} {
  const userFiles = rawFiles.filter(
    (f) =>
      !IT111_BUILT_IN_IDS.has(f.id) &&
      !LEGACY_REMOVED_BUILTIN_IDS.has(f.id) &&
      !LEGACY_REMOVED_BUILTIN_SOURCES.has(f.source_device || '') &&
      !(f.isBuiltIn && f.source_device !== 'Built-in IT111')
  );

  const existingById = new Map<number, WorkspaceFile>();
  for (const f of rawFiles) {
    if (IT111_BUILT_IN_IDS.has(f.id)) existingById.set(f.id, f);
  }

  let changed = userFiles.length !== rawFiles.filter((f) => !IT111_BUILT_IN_IDS.has(f.id)).length;
  if (existingById.size !== IT111_BUILT_IN_FILES.length) {
    changed = true;
  } else {
    for (const canonical of IT111_BUILT_IN_FILES) {
      const ex = existingById.get(canonical.id);
      if (
        !ex ||
        !ex.isBuiltIn ||
        !ex.isReadOnly ||
        ex.file_name !== canonical.file_name ||
        ex.subject !== canonical.subject ||
        ex.assetUrl !== canonical.assetUrl ||
        ex.content !== canonical.content
      ) {
        changed = true;
        break;
      }
    }
  }

  return {
    files: [...IT111_BUILT_IN_FILES, ...userFiles],
    changed,
  };
}
