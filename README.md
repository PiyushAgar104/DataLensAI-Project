# DataLensAI

<p align="center">
  <img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=28&duration=3000&pause=1000&color=28765B&center=true&vCenter=true&width=750&lines=Turning+Ideas+into+Better+Decisions.;Transform+Data+into+Insights.;Make+Smarter+Business+Decisions." alt="DataLensAI animated tagline" />
</p>

<p align="center">
  An intelligent data analytics platform designed to transform raw datasets into meaningful insights, visualizations, and actionable information.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Status-Active-28765B?style=for-the-badge" />
  <img src="https://img.shields.io/badge/Platform-Web%20Application-242A27?style=for-the-badge" />
  <img src="https://img.shields.io/badge/Focus-Data%20Analytics-B7C99A?style=for-the-badge" />
</p>

<p align="center">
  <a href="https://data-lens-ai-project.vercel.app/">Live Application</a> •
  <a href="https://github.com/PiyushAgar104/DataLensAI-Project">GitHub Repository</a>
</p>

---

## Overview

DataLensAI is a web-based analytics platform that helps users work with datasets and understand their data through structured analysis and visualizations.

**Our vision: Turn raw data into clear insights and better decisions.**

## Key Features

| Feature | Description |
|---|---|
| Dataset Upload | Upload supported CSV and Excel datasets. |
| Data Analysis | Explore dataset information and analytical results. |
| Data Visualization | Understand information through charts and graphs. |
| Analytics Dashboard | View key information in an organized workspace. |
| Dataset History | Access previously processed datasets where available. |
| Reports | Present analytical information in a structured format. |
| User Authentication | Account access through Supabase integration. |
| Subscription Plans | Free and paid plan management. |

*Feature availability depends on the current application implementation.*

## Technology Stack

<p align="center">
  <img src="https://skillicons.dev/icons?i=react,vite,python,fastapi,postgres,supabase,git,github" alt="Technology Stack" />
</p>

| Layer | Technology |
|---|---|
| Frontend | React, Vite |
| Backend | Python, FastAPI |
| Database | Supabase / PostgreSQL integration |
| Authentication | Supabase Auth |
| Data Processing | Pandas, NumPy |
| Visualization | Charting libraries |
| Version Control | Git, GitHub |

## How It Works

```mermaid
flowchart TD
    A[User Sign In / Sign Up] --> B[Analytics Workspace]
    B --> C[Upload Dataset]
    C --> D[Data Processing]
    D --> E[Data Analysis]
    E --> F[Visualizations]
    F --> G[Insights and Reports]
```

## Getting Started

### Prerequisites

- Node.js
- Python
- Git
- Supabase project configuration

### Clone Repository

```bash
git clone https://github.com/PiyushAgar104/DataLensAI-Project.git

cd DataLensAI-Project
```

### Frontend Setup

```bash
npm install
npm run dev
```

### Backend Setup

Create a Python virtual environment:

```bash
python -m venv venv
```

Install dependencies:

```bash
pip install -r requirements.txt
```

Start the backend using the FastAPI entry point configured in the project.

### Environment Configuration

Configure the required environment variables using the project's `.env.example` or deployment documentation.

Never commit secret keys, database passwords, or Supabase service-role credentials.

## Project Structure

```text
DataLensAI/
│
├── frontend/
│   ├── src/
│   ├── public/
│   └── package.json
│
├── backend/
│   ├── app/
│   └── requirements.txt
│
└── README.md
```

*Illustrative structure. Refer to the actual repository for current directories.*

## Development Roadmap

- [x] Analytics platform foundation
- [x] Dataset upload workflow
- [x] Dashboard interface
- [x] Authentication integration
- [ ] Advanced large-dataset processing
- [ ] Enhanced reporting and analytics
- [ ] AI-powered natural-language data analysis
- [ ] Advanced forecasting and predictive analytics

## Design Philosophy

DataLensAI follows a clean and professional visual identity.

| Color | Hex Code |
|---|---|
| Champagne | `#F4F0E8` |
| Graphite | `#242A27` |
| Emerald | `#28765B` |
| Soft Sage | `#B7C99A` |
| Warm Sand | `#D8BFA0` |

The interface keeps data, insights, and decisions at the center of the experience.

## Author

<p align="center">
  <b>Piyush Agar</b><br/>
  Developer & Creator of DataLensAI
  <br/><br/>
  <a href="https://github.com/PiyushAgar104">GitHub Profile</a>
</p>

---

<p align="center">
  <b>DataLensAI</b><br/>
  Turning Ideas into Better Decisions.
  <br/><br/>
  Made with purpose by Piyush Agar.
</p>
