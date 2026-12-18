// Fictional sample scenarios. No real company or client data.
// Each one has:
//   notes: the input text
//   demoExtraction: a prepared extraction for the free demo. It includes
//     deliberate mistakes (an invented feature with a fake quote, and a
//     paraphrased quote) so visitors can see the verification checks work.
//   expected: the answer key used by eval/run-eval.mjs

export const SAMPLES = [
  {
    id: 'chatbot-preferred-name',
    title: 'Chatbot: preferred name',
    blurb: 'Bank chatbot kickoff with product, engineering, compliance and contact centre',
    notes: `Kickoff: Preferred name in the chatbot
Attendees: Dana (Product), Marcus (Engineering), Leila (Compliance), Sam (Contact Centre)

Dana: Customers keep complaining that the chatbot greets them by their legal name. We want the bot to use the customer's preferred name if they have one on file.
Sam: About 1 in 5 chats that escalate to an agent mention the name issue. Agents spend time apologizing before they can help.
Marcus: The preferred name already exists in the customer profile API. We would add one field to the greeting call.
Leila: The legal name must still be used anywhere we confirm identity or show account documents.
Dana: The greeting should feel fast and personal.
Marcus: If the profile API times out, the bot should fall back to a generic greeting like "Hi there" instead of failing.
Sam: Customers should be able to update their preferred name directly in the chat.
Leila: Updating the name in chat is out of scope for this release. Name changes have to go through the secure profile page.
Dana: We want this live before the spring campaign. Success is fewer complaints about names in chat surveys.
Marcus: Preferred names can include accents and characters like apostrophes, so the bot needs to display them correctly.`,
    demoExtraction: {
      stories: [
        {
          title: 'As a customer, I want the chatbot to greet me by my preferred name, so that the conversation feels personal.',
          acceptance_criteria: [
            'Given a customer has a preferred name on file, when the chat starts, then the greeting uses the preferred name.',
            'The greeting should feel fast and personal.'
          ],
          source_quote: "We want the bot to use the customer's preferred name if they have one on file."
        },
        {
          title: 'As a customer, I want the chatbot to still greet me if my profile cannot load, so that the chat does not fail.',
          acceptance_criteria: [
            'Given the profile API times out, when the chat starts, then the bot shows a generic greeting such as "Hi there".'
          ],
          source_quote: 'If the profile API times out, the bot should fall back to a generic greeting'
        },
        {
          title: 'As a compliance officer, I want the legal name used for identity checks and account documents, so that records stay accurate.',
          acceptance_criteria: [
            'Given the bot is confirming identity, when it addresses the customer, then it uses the legal name.',
            'Given the bot shows an account document, then the document shows the legal name.'
          ],
          source_quote: 'The legal name must still be used anywhere we confirm identity or show account documents.'
        },
        {
          title: 'As a customer, I want accented names and apostrophes displayed correctly, so that my name is not misspelled.',
          acceptance_criteria: [
            "Given a preferred name contains accents or apostrophes (for example Zoë or O'Neil), when the greeting shows, then every character displays correctly."
          ],
          source_quote: 'Preferred names can include accents and apostrophes, so the bot must display them correctly.'
        },
        {
          title: 'As a customer, I want my nickname synced across the mobile app and web, so that I see the same name everywhere.',
          acceptance_criteria: [
            'Given I set a nickname on mobile, when I open web chat, then the same nickname is used.'
          ],
          source_quote: 'Customers also want their nickname synced across the mobile app and web.'
        }
      ],
      assumptions: [
        { text: 'Preferred name is optional, and many customers will not have one set.', source_quote: null }
      ],
      open_questions: [
        { text: 'What does "fast" mean for the greeting? Agree on a target response time.', source_quote: 'The greeting should feel fast and personal.' },
        { text: 'What is the go-live date for the spring campaign?', source_quote: 'We want this live before the spring campaign.' },
        { text: 'How are name complaints measured in chat surveys today, and what is the baseline?', source_quote: 'Success is fewer complaints about names in chat surveys.' }
      ],
      conflicts: [
        {
          description: 'Whether customers can update their preferred name inside the chat',
          speaker_a: 'Sam (Contact Centre)',
          quote_a: 'Customers should be able to update their preferred name directly in the chat.',
          speaker_b: 'Leila (Compliance)',
          quote_b: 'Updating the name in chat is out of scope for this release.'
        }
      ]
    },
    expected: {
      conflicts: [['update', 'chat']],
      questions: [['fast'], ['spring']],
      gaps: ['Accessibility', 'Audit and logging']
    }
  },
  {
    id: 'vendor-sso',
    title: 'Vendor portal SSO',
    blurb: 'Single sign-on for a third-party lending portal, with a security disagreement',
    notes: `Working session: Vendor portal single sign-on
Attendees: Priya (Product Owner), Tom (Identity Engineering), Grace (Vendor Manager), Ahmed (Security)

Priya: Staff currently keep a separate password for the LoanDesk vendor portal. We want them to sign in with their work account through single sign-on.
Grace: Only the mortgage team and their managers need access. That is roughly 120 people.
Tom: We can connect LoanDesk to our identity provider using SAML. The vendor has confirmed they support it.
Ahmed: Every login must require multi-factor authentication, no exceptions.
Tom: For contractors, we may want to skip MFA so onboarding is quicker.
Ahmed: When someone leaves the company, their vendor access has to be removed automatically the same day.
Grace: Managers should see a report of who accessed the portal each month.
Priya: The login experience should be seamless.
Tom: If the identity provider is down, users get an error page. We need a clear message with a help desk number.
Grace: The vendor contract renews in March, so we need this working before then.`,
    demoExtraction: {
      stories: [
        {
          title: 'As a mortgage team member, I want to sign in to LoanDesk with my work account, so that I do not manage a separate password.',
          acceptance_criteria: [
            'Given I am signed in to my work account, when I open LoanDesk, then I am signed in through single sign-on.',
            'The login experience is seamless.'
          ],
          source_quote: 'We want them to sign in with their work account through single sign-on.'
        },
        {
          title: 'As a security lead, I want every LoanDesk login to require multi-factor authentication, so that vendor access is protected.',
          acceptance_criteria: ['Given any user signs in, when authentication starts, then MFA is required.'],
          source_quote: 'Every login must require multi-factor authentication, no exceptions.'
        },
        {
          title: 'As a vendor manager, I want access limited to the mortgage team and their managers, so that only the right people reach the portal.',
          acceptance_criteria: ['Given a user is not in the mortgage team access group, when they try to sign in, then access is denied.'],
          source_quote: 'Only the mortgage team and their managers need access.'
        },
        {
          title: 'As a security lead, I want vendor access removed the same day someone leaves, so that former staff cannot reach vendor data.',
          acceptance_criteria: ['Given an employee is marked as departed, when the day ends, then their LoanDesk access is removed automatically.'],
          source_quote: 'When someone leaves the company, their vendor access has to be removed automatically the same day.'
        },
        {
          title: 'As a manager, I want a monthly report of portal access, so that I can review who used the portal.',
          acceptance_criteria: ['Given a new month starts, then managers can see a report of every user who accessed LoanDesk last month.'],
          source_quote: 'Managers should see a report of who accessed the portal each month.'
        },
        {
          title: 'As a user, I want a clear error message with the help desk number when sign-in is down, so that I know who to call.',
          acceptance_criteria: ['Given the identity provider is down, when I try to sign in, then I see a clear message with the help desk number.'],
          source_quote: 'We need a clear message with the help desk number.'
        },
        {
          title: 'As a user, I want to reset my LoanDesk password from the vendor site, so that I can recover my account myself.',
          acceptance_criteria: ['Given I forgot my password, when I click reset on LoanDesk, then I receive a reset link.'],
          source_quote: 'Users should still be able to reset their vendor password from the LoanDesk site.'
        }
      ],
      assumptions: [{ text: 'Contractors are included in the roughly 120 people who need access.', source_quote: null }],
      open_questions: [
        { text: 'Are contractors exempt from MFA? This conflicts with the security requirement.', source_quote: 'For contractors, we may want to skip MFA so onboarding is quicker.' },
        { text: 'What does a seamless login mean? Define the maximum number of steps or seconds.', source_quote: 'The login experience should be seamless.' },
        { text: 'What is the exact March renewal date, and what is the go-live deadline?', source_quote: 'The vendor contract renews in March, so we need this working before then.' }
      ],
      conflicts: [
        {
          description: 'Whether contractors can skip multi-factor authentication',
          speaker_a: 'Ahmed (Security)',
          quote_a: 'Every login must require multi-factor authentication, no exceptions.',
          speaker_b: 'Tom (Identity Engineering)',
          quote_b: 'For contractors, we may want to skip MFA so onboarding is quicker.'
        }
      ]
    },
    expected: {
      conflicts: [['mfa', 'contractor']],
      questions: [['seamless'], ['march']],
      gaps: ['Accessibility', 'Performance']
    }
  },
  {
    id: 'agent-locator',
    title: 'Agent locator map',
    blurb: 'Small money transfer business adding a location finder to its website',
    notes: `Call notes: Agent locator page
Attendees: Hodan (Owner), Kevin (Web Developer), Amina (Customer Service)

Hodan: Customers call us every day asking where the nearest agent location is. We want a page on the website that shows all our agent locations on a map.
Amina: Most callers are on their phones, so the page has to work well on mobile.
Kevin: I suggest a free map library instead of a paid maps service. It keeps the monthly cost at zero.
Hodan: Each location should show the address, phone number and opening hours.
Amina: Customers also ask which locations are open on Sundays. A filter for that would cut a lot of calls.
Kevin: Location data can live in a simple spreadsheet that the team updates.
Hodan: Only I should be able to change the location list.
Amina: The whole customer service team should be able to update hours, because they hear about changes first.
Hodan: The page should load quickly, and it has to be easy to use for older customers.
Kevin: Users could share their location to see the closest agent, but we should not store it.`,
    demoExtraction: {
      stories: [
        {
          title: 'As a customer, I want to see all agent locations on a map, so that I can find the nearest one without calling.',
          acceptance_criteria: ['Given I open the locator page, when it loads, then every active agent location appears on the map.'],
          source_quote: 'We want a page on the website that shows all our agent locations on a map.'
        },
        {
          title: 'As a customer on my phone, I want the locator to work well on mobile, so that I can use it on the go.',
          acceptance_criteria: ['The page should load quickly on mobile.'],
          source_quote: 'Most callers are on their phones, so the page has to work well on mobile.'
        },
        {
          title: "As a customer, I want each location's address, phone number and opening hours, so that I can plan my visit.",
          acceptance_criteria: ['Given I select a location, then I see its address, phone number and opening hours.'],
          source_quote: 'Each location should show the address, phone number and opening hours.'
        },
        {
          title: 'As a customer, I want to filter for locations open on Sundays, so that I do not travel to a closed agent.',
          acceptance_criteria: ['Given I turn on the Sunday filter, then only locations open on Sunday appear.'],
          source_quote: 'Customers also ask which locations are open on Sundays.'
        },
        {
          title: 'As a customer, I want to share my location to see the closest agent, so that I find help faster.',
          acceptance_criteria: [
            'Given I allow location access, when the map loads, then the closest agent is highlighted.',
            'Given I share my location, then it is never stored.'
          ],
          source_quote: 'Users could share their location to see the closest agent, but we should not store it.'
        },
        {
          title: 'As a customer, I want to book an appointment at an agent location, so that I can skip the line.',
          acceptance_criteria: ['Given I pick a location, when I choose a time slot, then my appointment is confirmed.'],
          source_quote: 'Customers want to book appointments online before visiting.'
        }
      ],
      assumptions: [
        { text: 'A free map library will meet the mobile performance needs.', source_quote: 'I suggest a free map library instead of a paid maps service.' }
      ],
      open_questions: [
        { text: 'What counts as loading quickly? Set a target, for example under 3 seconds on a mobile connection.', source_quote: 'The page should load quickly, and it has to be easy to use for older customers.' },
        { text: 'What does easy to use mean for older customers? Agree on text size and contrast requirements.', source_quote: 'it has to be easy to use for older customers' }
      ],
      conflicts: [
        {
          description: 'Who is allowed to edit location data',
          speaker_a: 'Hodan (Owner)',
          quote_a: 'Only I should be able to change the location list.',
          speaker_b: 'Amina (Customer Service)',
          quote_b: 'The whole customer service team should be able to update hours, because they hear about changes first.'
        }
      ]
    },
    expected: {
      conflicts: [['location list', 'update hours']],
      questions: [['quickly'], ['older']],
      gaps: ['Security', 'Audit and logging']
    }
  }
];
