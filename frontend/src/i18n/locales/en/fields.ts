// The explanations and hints of form fields. `help` is behind the icon beside
// a label: what the field means and how its value is used. `hint` is under
// the field: the form a value takes, its limits and what follows from it, so
// that nobody has to open anything to fill the field in.
//
// What is said of the gateway was read from OpenShell v0.1.13.
const fields = {
  environment: {
    label: 'Environment variables',
    item: 'Environment variable',
    add: 'Add variable',
    keyPlaceholder: 'LOG_LEVEL',
    valuePlaceholder: 'debug',
    help: 'Settings that programs in the sandbox read when they start. To add several at once, paste the lines of an .env file into a name.',
  },
  labels: {
    label: 'Labels',
    item: 'Label',
    add: 'Add label',
    keyPlaceholder: 'team',
    valuePlaceholder: 'ml',
    help: 'Short tags for grouping and filtering, such as team = ml or kind = agent.',
  },
  annotations: {
    label: 'Annotations',
    item: 'Annotation',
    add: 'Add annotation',
    keyPlaceholder: 'owner',
    valuePlaceholder: 'ML platform team',
    help: 'Notes kept for people and tools, such as who owns this. Unlike a label, the value can be any text.',
    hint: "Optional. You can't filter by annotations.",
  },
  cpu: {
    label: 'CPU',
    help: 'The most processor time a sandbox can use. One core is one processor kept fully busy, and 500 millicores is half of that.',
    hint: 'Optional. Such as 2 or 0.5 cores, or 500 millicores.',
  },
  memory: {
    label: 'Memory',
    help: 'The most memory a sandbox can use. A program that needs more can be stopped. GiB counts in steps of 1,024 and GB in steps of 1,000, so 4 GiB is a little more than 4 GB.',
    hint: 'Optional. A whole number, such as 4 GiB or 512 MiB.',
  },
  gpus: {
    label: 'GPUs',
    help: 'How many GPUs a sandbox gets, out of those on the machine or cluster that runs it.',
    hint: 'Optional. A gateway that runs sandboxes in microVMs allows one, and ignores CPU and memory.',
  },
  logLevel: {
    label: 'Log level',
    help: "How much OpenShell's own process in the sandbox writes to the sandbox's log. trace says the most and error the least. It doesn't change what your agent logs.",
    default: 'Gateway default',
  },
  runtimeClass: {
    label: 'Runtime class',
    placeholder: 'kata',
    help: "Which of a Kubernetes cluster's container runtimes starts the sandbox, such as one that adds stronger isolation. Your cluster's administrator can tell you the names.",
    hint: 'Optional. For Kubernetes only: the Docker and VM drivers reject it, and the Podman driver ignores it.',
  },
  driverConfig: {
    label: 'Driver config',
    help: "Settings that only one way of running sandboxes understands, such as which Kubernetes nodes to use. Each part goes under a driver's name: docker, podman, kubernetes or vm. The gateway uses the part for its own driver.",
    hint: 'Optional. A JSON object. The gateway refuses it unless its administrator turned on allow_driver_config.',
  },
  sandboxName: {
    label: 'Name',
    help: 'What the sandbox is called in lists and commands, and in the web addresses of the services it exposes.',
    hint: 'Optional. Leave it empty to get a generated name. Up to 19 lowercase letters, digits and hyphens.',
  },
  image: {
    label: 'Image',
    placeholder: 'registry.example.com/team/sandbox:1.2',
    help: 'The container image a sandbox runs: its files, tools and agent. The gateway downloads it, so it has to be able to reach the registry the image is in.',
    hasSpace: 'An image reference has no spaces.',
    // {{image}} is the reference a bare name stands for.
    resolved:
      "Resolves to {{image}}, one of OpenShell's community images, which are no longer updated.",
  },
  template: {
    name: {
      label: 'Name',
      placeholder: 'claude-harness',
      help: 'What you pick the template by when you create a sandbox. No two templates in a workspace can share one.',
      hint: 'Lowercase letters, digits and hyphens.',
    },
    imageHint:
      "Optional. Leaving it empty uses the gateway's default image for every sandbox created from the template.",
    environmentHint:
      'Optional. Set in every sandbox created from the template. For API keys and tokens, attach a provider to the sandbox instead.',
    labelsHint:
      'Optional. They label the template, not the sandboxes created from it.',
    annotationsHelp:
      'Notes kept with the template, such as who owns it. One named description is shown beside the template when you create a sandbox.',
    readyWithin: {
      label: 'Ready within',
      help: 'How soon after you create a sandbox it should be ready to use. It is a target the gateway aims for, not a promise.',
      invalid:
        'Enter a whole number of seconds, minutes or hours, such as 30s or 5m.',
    },
    maxBurst: {
      label: 'Max burst',
      help: 'How many sandboxes to keep started and waiting, so that this many can be created at once without a wait. The gateway may keep fewer.',
    },
    startup: {
      hint: 'Optional. Set both to keep sandboxes started ahead of time. This works on a Kubernetes gateway with warm pools turned on, and changes nothing elsewhere.',
      needsBurst: 'Add a max burst: the time alone changes nothing.',
      needsTime: 'Add a ready within time: the burst alone changes nothing.',
    },
  },
  sandbox: {
    environmentHint:
      'Optional. Visible on the sandbox page. For API keys and tokens, attach a provider instead.',
    labelsHint: 'Optional. Used to filter the sandbox list.',
    policyHelp:
      'What the sandbox may reach on the network and which files it may use. Start from the closest one and change it below.',
    providersHelp:
      "A provider holds a credential, such as an API key, and the endpoints it's used with. The sandbox never sees the credential: it gets a placeholder, and the gateway swaps in the real value on outgoing requests.",
    readWriteHelp:
      'Folders and files that programs in the sandbox can read, change and add to. A folder includes everything in it.',
    readOnlyHelp:
      'Folders and files that programs in the sandbox can open and run, but not change. A folder includes everything in it.',
  },
  service: {
    sandbox: {
      label: 'Sandbox',
      help: 'The sandbox that runs the service.',
    },
    name: {
      label: 'Service name',
      help: "Tells apart several services of one sandbox. It becomes part of the service's web address.",
      hint: "Optional. Up to 19 lowercase letters, digits and hyphens. Leave it empty for the sandbox's one unnamed service.",
    },
    port: {
      label: 'Target port',
      help: 'The port number your program prints when it starts, such as 3000 or 8080. It has to accept HTTP or WebSocket connections.',
      hint: 'The port the service listens on inside the sandbox, on 127.0.0.1. From 1 to 65535.',
    },
    rowPort: 'Service port',
  },
  forwardPort: {
    label: 'Port',
    help: 'The same port on your machine and in the sandbox. Once a command below is running, open localhost with this port.',
    hint: 'From 1 to 65535. The commands below use it.',
    invalid: 'Enter a port from 1 to {{max}}.',
  },
  endpoint: {
    host: {
      help: 'The server programs in the sandbox may connect to, by name. Leave out https:// and any path.',
    },
    ports: {
      help: 'The number the service answers on. HTTPS uses 443, HTTP uses 80, and PostgreSQL uses 5432.',
    },
    port: { label: 'Port', hint: 'From 1 to 65535. HTTPS uses 443.' },
    access: {
      help: 'Which requests get through. Read-only allows GET, HEAD and OPTIONS. Read-write adds POST, PUT and PATCH. Full allows every method, DELETE too.',
    },
    hostAccessHelp:
      'What programs may do on this host once connected. OpenShell reads each HTTP request and blocks the ones you leave out.',
    protocol: {
      help: 'How OpenShell reads the traffic. REST checks each HTTP request. WebSocket also checks the messages the client sends. TCP and None allow the connection without looking inside, for example for a database.',
    },
    enforcement: {
      help: 'What happens to a request the access setting leaves out. Audit is useful to see what an agent needs before you block anything.',
    },
    binaries: {
      help: 'The programs allowed to connect. OpenShell matches the file that actually runs, not a link to it. A blocked program shows up under Proposals with its exact path.',
    },
    allowedIps: {
      help: 'Needed only for a host on a private network. OpenShell blocks internal addresses otherwise, so that a name that looks public cannot lead inside your network.',
    },
  },
  requestRule: {
    kind: {
      help: 'Allow lets matching requests through. Deny blocks matching requests that another rule or the access preset allows.',
    },
    method: {
      label: 'Method',
      help: 'What a request does: GET reads, POST and PUT write, DELETE removes. A WebSocket connection starts with GET, and each message the client sends counts as WEBSOCKET_TEXT.',
      hint: 'Choose one or type another. Sent in upper case.',
      invalid: 'A method is one word, such as GET.',
      choices: {
        GET: 'Read',
        HEAD: 'Read the headers only',
        OPTIONS: 'Ask what is allowed',
        POST: 'Create or submit',
        PUT: 'Replace',
        PATCH: 'Change a part',
        DELETE: 'Remove',
        '*': 'Any method',
        WEBSOCKET_TEXT: 'A message on a WebSocket',
      },
    },
    path: {
      label: 'Path',
      help: 'The part of the address after the host. * stands for one part of a path, and ** for one part or more: /repos/*/issues, or /v1/**.',
      hint: 'Starts with /, or ** for every path.',
    },
  },
  profile: {
    id: {
      label: 'Profile ID',
      placeholder: 'my-custom-llm',
      help: 'The short name that providers of this type refer to, in the dashboard and on the command line.',
      hint: 'Lowercase letters, digits and hyphens.',
    },
    displayName: {
      label: 'Display name',
      placeholder: 'My custom LLM',
      help: 'The name people see in the list of provider types.',
    },
    description: {
      label: 'Description',
      placeholder: 'Our own model server, for the ML team.',
      hint: 'Optional. Shown under the type when someone adds a provider.',
    },
    category: {
      label: 'Category',
      help: "Groups the type with similar ones. It doesn't change what a provider can do.",
    },
    categories: {
      INFERENCE: 'APIs that run models.',
      AGENT: 'Agents and coding tools.',
      SOURCE_CONTROL: 'Git hosting, such as GitHub or GitLab.',
      MESSAGING: 'Chat, email and notifications.',
      DATA: 'Storage, databases and documents.',
      KNOWLEDGE: 'Search and retrieval.',
      OTHER: 'Anything else.',
    },
    inference:
      "Says that this type serves models. It is information for people and doesn't change access.",
    credentials: {
      label: 'Credentials',
      help: 'The keys or tokens a provider of this type asks for. Environment variables are the names programs in the sandbox look for them under, such as OPENAI_API_KEY.',
      hint: 'What someone fills in when they add a provider of this type. Separate several variables with commas.',
    },
    endpoints: {
      label: 'Network endpoints',
      help: 'The hosts that sandboxes with this provider may reach. OpenShell adds the credential to the requests that go there.',
      hint: 'Ports go from 1 to 65535; HTTPS uses 443. Choose REST for ordinary web APIs.',
    },
  },
  provider: {
    name: {
      label: 'Name',
      help: 'What you pick the provider by when you attach it to a sandbox.',
      hint: 'Choosing a type fills in a free name, which you can change.',
    },
    type: {
      label: 'Type',
      help: 'The service the credential is for. The type sets which credentials are asked for below and which hosts a sandbox may reach with them.',
    },
    credential:
      'Where to get it: usually the API keys or access tokens page of the service. The gateway keeps the value and never shows it again.',
    storeAs:
      'The name of the environment variable that programs in the sandbox find this credential under. Choose the one your tool looks for.',
    expiry: {
      help: 'When the service stops accepting this credential. After that time the gateway no longer gives it to sandboxes.',
      hint: 'Optional. A date or time to come, such as 2030-01-01 or 2030-01-01T00:00:00Z. Leave it empty to keep the current value.',
      invalid:
        'Enter a future date such as 2030-01-01T00:00:00Z, or a future time in epoch milliseconds.',
      // {{label}} is the field's label.
      choose: 'Choose a date for {{label}}',
    },
    config: {
      label: 'Configuration',
      help: "Settings of this provider that aren't secret, such as a base URL. Which names mean something depends on the type.",
    },
  },
  refresh: {
    credential: {
      label: 'Credential',
      help: "Which of the provider's credentials the gateway keeps fresh. It replaces the stored value before the old one expires.",
    },
    strategy: {
      label: 'Strategy',
      help: "How the gateway gets a new credential. It depends on what the service offers; the service's documentation names one of these.",
    },
    strategies: {
      'oauth2-refresh-token':
        'Trades a refresh token for new access tokens. For accounts that someone signed in to.',
      'oauth2-client-credentials':
        "Signs in as an application with its ID and secret. For services that don't involve a person.",
      'google-service-account-jwt':
        'Signs in as a Google service account, with the email and private key from its JSON key file.',
      'aws-sts-assume-role': 'Asks AWS for short-lived keys of an IAM role.',
    },
    material: {
      label: 'Material',
      help: 'What the gateway signs in with to get a new credential. The names to use depend on the strategy, and are offered in the list.',
      // {{required}} and {{optional}} are lists of names.
      hint: 'Needs {{required}}.',
      hintOptional: 'Needs {{required}}. Can also take {{optional}}.',
      keys: {
        client_id: "The application's ID at the service",
        client_secret: "The application's secret",
        refresh_token: 'The long-lived token from signing in',
        tenant_id: 'The directory, for Microsoft Entra',
        client_email: "The service account's email",
        private_key: 'From the JSON key file',
        subject: 'The user to act as',
        role_arn: 'The role to take on',
        session_name: "The name shown in AWS's logs",
        external_id: 'If the role asks for one',
        aws_region: 'Such as us-east-1',
        aws_access_key_id: 'The key that may take on the role',
        aws_secret_access_key: "That key's secret",
        aws_session_token: 'Only with a temporary key',
      },
    },
    expiresAt: {
      label: 'Expires at',
      help: 'When the value stored now stops working, so that the gateway knows by when to replace it.',
      hint: 'Optional. In your local time.',
    },
  },
  member: {
    subject: {
      help: 'The ID that your sign-in service gives each person or program. The gateway matches it exactly.',
    },
    role: {
      help: 'A user creates and uses sandboxes, and attaches providers to them. An admin also manages providers, policies, settings and members. Only a platform admin can add an admin.',
    },
  },
  workspace: {
    name: {
      label: 'Name',
      placeholder: 'team-a',
      help: 'A workspace keeps the sandboxes, providers and members of one team or project apart from the rest. The name is part of commands and web addresses.',
      hint: 'Up to 19 lowercase letters, digits and hyphens, such as team-a.',
    },
    labelsHint:
      "Optional. Use labels to filter the workspace list. They can't be changed after the workspace is created.",
  },
  setting: {
    key: {
      label: 'Key',
      help: "The setting's name. The list has the ones OpenShell documents, with what each does.",
      hint: 'Choose one or type another. The gateway refuses a name it does not know.',
    },
    value: {
      label: 'Value',
      help: 'The type is the kind of value the setting takes. For a setting from the list it is already chosen.',
      typeHint: 'The gateway rejects a value of another type.',
    },
  },
  terminal: {
    environmentHint:
      'Optional. For this session only. For API keys and tokens, attach a provider to the sandbox instead.',
    command: {
      help: "The program the session runs. It isn't split by a shell, so each argument needs a line of its own.",
    },
    workdir: {
      label: 'Working directory',
      placeholder: '/sandbox',
      help: 'The folder the command starts in, as if you had run cd first.',
      hint: "Optional. A full path in the sandbox. Leave it empty for the sandbox's usual folder.",
    },
  },
  logsSince: {
    label: 'Since',
    placeholder: 'Since, e.g. 5m',
    choices: {
      '5m': 'The last 5 minutes',
      '15m': 'The last 15 minutes',
      '1h': 'The last hour',
      '6h': 'The last 6 hours',
      '24h': 'The last day',
    },
  },
} as const;

export default fields;
