# High Level Overview
The Purdue Triathlon Member portal is a web app designed to make administration quick and easy. Members create accounts with a username and password, and they use their account to manage administration related tasks. This first version includes assigned officer position roles, reimbursement requests, due payment verification, and volunteer hour tracking. 

# In Depth Feature Description
1. User Accounts
Members login or create an account using a username and password. During signup, they provide a name (first/last), email, tshirt size, usat number (optional), and a due-payment tier with a screenshot of proof. Members can login to update their info, delete their account, etc.
2. Role-specific Dashboards
Some members have board positions, called officer roles. Some roles have special access on the site. Role specific access is outlined below for each officer. If none, nothing is listed

W - write access
R - read access

a. President
WR everything

b. Vice President
WR everything

c. Treasurer
WR treasury dashboard

d. Webmaster
R everything

e. Volunteer & Fundraising
WR Volunteer hour tracking dashboad

f. Travel Coordinator
WR Travel Coordination Dashboard

g. Race Director

h. Assistant Race Director

i. Social Media

j. Social Chair
WR Alumni contact dashboard

k. Women's Captain

l. Run Captain

m. Bike Captain

n. Swim Captain


3. Post-graduation and more account data
Each user account has a history of their club membership and officer history. They can mark themselves as alumni and provide an email address for contact after they graduate. They can login and manage their account any time, including hiding their email from the list or deleting their account.

# Dashboard Specific Description
1. Treasury Dashboard
This dashboard is where requests related to money go. Members can fill out a reimbursement request with amount owed, credit card statement screenshot, and reciept image, and it goes to this dashboard to be approved. It's either pending treasury approval, pending BOSO approval, denied or complete. This is updated by the treasurer and members can only see the info about their request. The same type of thing for due payments. Members select either General ($15), Competitive ($30) or Elite ($150), and they submit a screenshot proving their payment. The treasurer approves it, and it's either pending approval, complete, or denied.
2. Volunteer Tracking Dashboard
The volunteer coordinator can create volunteer opportunities with name and date info, and then assign members who volunteered. This is to have a record of volunteering.
3. Travel Coordination Dashboard
Not implemented yet
4. Alumni Contact Dashboard
Not implemented yet

# Technical Info
The app should use a supabase/flask backend and a react frontend. The UI should be mostly white, with black and gold accents. There should be CRUD actions for everything with standardized routes. There should be a recover password feature.
