import exteriorPhoto from '../assets/onboarding/exterior.png'

export const initialInspectionRecords = [
  {
    id: 'ongoing-sample',
    status: 'ongoing',
    date: '2026-12-02',
    time: '11:00 AM',
    startTime: '11:00 AM',
    property: {
      name: 'Lekki Phase 2, Lagos',
      description: 'Duplex Apartment with shared roommate',
      agent: 'Babalola Samuel',
      image: exteriorPhoto,
      imageAlt: 'Modern duplex apartment exterior',
    },
  },
  {
    id: 'upcoming-sample',
    status: 'upcoming',
    date: '2026-12-12',
    time: '01:00 PM',
    property: {
      name: 'Lekki Phase 2, Lagos',
      description: 'Duplex Apartment with shared roommate',
      agent: 'Babalola Samuel',
      image: exteriorPhoto,
      imageAlt: 'Modern duplex apartment exterior',
    },
  },
  {
    id: 'completed-sample',
    status: 'completed',
    date: '2026-11-28',
    time: '10:00 AM',
    property: {
      name: 'Lekki Phase 2, Lagos',
      description: 'Duplex Apartment with shared roommate',
      agent: 'Babalola Samuel',
      image: exteriorPhoto,
      imageAlt: 'Modern duplex apartment exterior',
    },
  },
]
