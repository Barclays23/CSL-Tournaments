/* eslint-disable */

// @ts-nocheck

// noinspection JSUnusedGlobalSymbols

// Generated TanStack Router route tree with public and administrator layouts.

import { createRoute } from '@tanstack/react-router'
import { Route as rootRouteImport } from './routes/__root'
import { UserLayout } from './components/layout/UserLayout'
import { AdminRouteLayout } from './components/layout/AdminRouteLayout'
import { Route as IndexRouteImport } from './routes/index'
import { Route as LoginRouteImport } from './routes/login'
import { Route as RegisterRouteImport } from './routes/register'
import { Route as VerifyEmailRouteImport } from './routes/verify-email'
import { Route as SetPasswordRouteImport } from './routes/set-password'
import { Route as ProfileRouteImport } from './routes/profile'
import { Route as NewsIndexRouteImport } from './routes/news/index'
import { Route as NewsSlugRouteImport } from './routes/news/$slug'
import { Route as AdminDashboardRouteImport } from './routes/admin/dashboard'
import { Route as AdminLoginRouteImport } from './routes/admin/login'
import { Route as AdminSettingsRouteImport } from './routes/admin/settings'
import { Route as AdminAuctionsRouteImport } from './routes/admin/auctions'
import { Route as AdminManagersRouteImport } from './routes/admin/managers'
import { Route as AdminMatchesIndexRouteImport } from './routes/admin/matches/index'
import { Route as AdminMatchesMatchIdRouteImport } from './routes/admin/matches/$matchId'
import { Route as AdminNewsRouteImport } from './routes/admin/news'
import { Route as AdminOrganizersRouteImport } from './routes/admin/organizers'
import { Route as AdminPlayersIndexRouteImport } from './routes/admin/players/index'
import { Route as AdminPlayersPlayerIdRouteImport } from './routes/admin/players/$playerId'
import { Route as AdminSeasonsIndexRouteImport } from './routes/admin/seasons/index'
import { Route as AdminSeasonsSeasonIdRouteImport } from './routes/admin/seasons/$seasonId'
import { Route as AdminSponsorsRouteImport } from './routes/admin/sponsors'
import { Route as AdminUsersRouteImport } from './routes/admin/users'
import { Route as AdminPredictionsRouteImport } from './routes/admin/predictions'
import { Route as AdminTeamsIndexRouteImport } from './routes/admin/teams/index'
import { Route as AdminTeamsTeamIdRouteImport } from './routes/admin/teams/$teamId'
import { Route as AdminVenuesRouteImport } from './routes/admin/venues'
import { Route as LogoutRouteImport } from './routes/logout'
import { Route as MatchesIndexRouteImport } from './routes/matches/index'
import { Route as MatchesMatchIdRouteImport } from './routes/matches/$matchId'
import { Route as StandingsIndexRouteImport } from './routes/standings/index'
import { Route as PlayersPlayerIdRouteImport } from './routes/players/$playerId'
import { Route as TeamsTeamIdRouteImport } from './routes/teams/$teamId'
import { Route as PredictionsRouteImport } from './routes/predictions'
import { Route as MyPredictionsRouteImport } from './routes/my-predictions'
import { Route as PredictionResultsRouteImport } from './routes/prediction-results'

const UserLayoutRoute = createRoute({
  getParentRoute: () => rootRouteImport,
  id: '/_user',
  component: UserLayout,
})
const AdminLayoutRoute = createRoute({
  getParentRoute: () => rootRouteImport,
  id: '/_admin',
  component: AdminRouteLayout,
})

const IndexRoute = IndexRouteImport.update({ id: '/', path: '/', getParentRoute: () => UserLayoutRoute } as any)
const LoginRoute = LoginRouteImport.update({ id: '/login', path: '/login', getParentRoute: () => UserLayoutRoute } as any)
const RegisterRoute = RegisterRouteImport.update({ id: '/register', path: '/register', getParentRoute: () => UserLayoutRoute } as any)
const VerifyEmailRoute = VerifyEmailRouteImport.update({ id: '/verify-email', path: '/verify-email', getParentRoute: () => UserLayoutRoute } as any)
const SetPasswordRoute = SetPasswordRouteImport.update({ id: '/set-password', path: '/set-password', getParentRoute: () => UserLayoutRoute } as any)
const ProfileRoute = ProfileRouteImport.update({ id: '/profile', path: '/profile', getParentRoute: () => UserLayoutRoute } as any)
const NewsIndexRoute = NewsIndexRouteImport.update({ id: '/news/', path: '/news/', getParentRoute: () => UserLayoutRoute } as any)
const NewsSlugRoute = NewsSlugRouteImport.update({ id: '/news/$slug', path: '/news/$slug', getParentRoute: () => UserLayoutRoute } as any)
const AdminLoginRoute = AdminLoginRouteImport.update({ id: '/admin/login', path: '/admin/login', getParentRoute: () => UserLayoutRoute } as any)
const MatchesIndexRoute = MatchesIndexRouteImport.update({ id: '/matches/', path: '/matches/', getParentRoute: () => UserLayoutRoute } as any)
const MatchesMatchIdRoute = MatchesMatchIdRouteImport.update({ id: '/matches/$matchId', path: '/matches/$matchId', getParentRoute: () => UserLayoutRoute } as any)
const StandingsIndexRoute = StandingsIndexRouteImport.update({ id: '/standings/', path: '/standings/', getParentRoute: () => UserLayoutRoute } as any)
const PlayersPlayerIdRoute = PlayersPlayerIdRouteImport.update({ id: '/players/$playerId', path: '/players/$playerId', getParentRoute: () => UserLayoutRoute } as any)
const TeamsTeamIdRoute = TeamsTeamIdRouteImport.update({ id: '/teams/$teamId', path: '/teams/$teamId', getParentRoute: () => UserLayoutRoute } as any)
const PredictionsRoute = PredictionsRouteImport.update({ id: '/predictions', path: '/predictions', getParentRoute: () => UserLayoutRoute } as any)
const MyPredictionsRoute = MyPredictionsRouteImport.update({ id: '/my-predictions', path: '/my-predictions', getParentRoute: () => UserLayoutRoute } as any)
const PredictionResultsRoute = PredictionResultsRouteImport.update({ id: '/prediction-results', path: '/prediction-results', getParentRoute: () => UserLayoutRoute } as any)

const AdminDashboardRoute = AdminDashboardRouteImport.update({ id: '/admin/dashboard', path: '/admin/dashboard', getParentRoute: () => AdminLayoutRoute } as any)
const AdminAuctionsRoute = AdminAuctionsRouteImport.update({ id: '/admin/auctions', path: '/admin/auctions', getParentRoute: () => AdminLayoutRoute } as any)
const AdminManagersRoute = AdminManagersRouteImport.update({ id: '/admin/managers', path: '/admin/managers', getParentRoute: () => AdminLayoutRoute } as any)
const AdminMatchesIndexRoute = AdminMatchesIndexRouteImport.update({ id: '/admin/matches/', path: '/admin/matches/', getParentRoute: () => AdminLayoutRoute } as any)
const AdminMatchesMatchIdRoute = AdminMatchesMatchIdRouteImport.update({ id: '/admin/matches/$matchId', path: '/admin/matches/$matchId', getParentRoute: () => AdminLayoutRoute } as any)
const AdminNewsRoute = AdminNewsRouteImport.update({ id: '/admin/news', path: '/admin/news', getParentRoute: () => AdminLayoutRoute } as any)
const AdminOrganizersRoute = AdminOrganizersRouteImport.update({ id: '/admin/organizers', path: '/admin/organizers', getParentRoute: () => AdminLayoutRoute } as any)
const AdminPlayersIndexRoute = AdminPlayersIndexRouteImport.update({ id: '/admin/players/', path: '/admin/players/', getParentRoute: () => AdminLayoutRoute } as any)
const AdminPlayersPlayerIdRoute = AdminPlayersPlayerIdRouteImport.update({ id: '/admin/players/$playerId', path: '/admin/players/$playerId', getParentRoute: () => AdminLayoutRoute } as any)
const AdminSeasonsIndexRoute = AdminSeasonsIndexRouteImport.update({ id: '/admin/seasons/', path: '/admin/seasons/', getParentRoute: () => AdminLayoutRoute } as any)
const AdminSeasonsSeasonIdRoute = AdminSeasonsSeasonIdRouteImport.update({ id: '/admin/seasons/$seasonId', path: '/admin/seasons/$seasonId', getParentRoute: () => AdminLayoutRoute } as any)
const AdminSponsorsRoute = AdminSponsorsRouteImport.update({ id: '/admin/sponsors', path: '/admin/sponsors', getParentRoute: () => AdminLayoutRoute } as any)
const AdminUsersRoute = AdminUsersRouteImport.update({ id: '/admin/users', path: '/admin/users', getParentRoute: () => AdminLayoutRoute } as any)
const AdminPredictionsRoute = AdminPredictionsRouteImport.update({ id: '/admin/predictions', path: '/admin/predictions', getParentRoute: () => AdminLayoutRoute } as any)
const AdminTeamsIndexRoute = AdminTeamsIndexRouteImport.update({ id: '/admin/teams/', path: '/admin/teams/', getParentRoute: () => AdminLayoutRoute } as any)
const AdminTeamsTeamIdRoute = AdminTeamsTeamIdRouteImport.update({ id: '/admin/teams/$teamId', path: '/admin/teams/$teamId', getParentRoute: () => AdminLayoutRoute } as any)
const AdminVenuesRoute = AdminVenuesRouteImport.update({ id: '/admin/venues', path: '/admin/venues', getParentRoute: () => AdminLayoutRoute } as any)
const AdminSettingsRoute = AdminSettingsRouteImport.update({ id: '/admin/settings', path: '/admin/settings', getParentRoute: () => AdminLayoutRoute } as any)
const LogoutRoute = LogoutRouteImport.update({ id: '/logout', path: '/logout', getParentRoute: () => UserLayoutRoute } as any)

export interface FileRoutesByFullPath {
  '/login': typeof LoginRoute
  '/register': typeof RegisterRoute
  '/verify-email': typeof VerifyEmailRoute
  '/set-password': typeof SetPasswordRoute
  '/profile': typeof ProfileRoute
  '/news/': typeof NewsIndexRoute
  '/news/$slug': typeof NewsSlugRoute
  '/': typeof IndexRoute
  '/admin/login': typeof AdminLoginRoute
  '/matches/': typeof MatchesIndexRoute
  '/matches/$matchId': typeof MatchesMatchIdRoute
  '/standings/': typeof StandingsIndexRoute
  '/players/$playerId': typeof PlayersPlayerIdRoute
  '/teams/$teamId': typeof TeamsTeamIdRoute
  '/predictions': typeof PredictionsRoute
  '/my-predictions': typeof MyPredictionsRoute
  '/prediction-results': typeof PredictionResultsRoute
  '/admin/dashboard': typeof AdminDashboardRoute
  '/admin/auctions': typeof AdminAuctionsRoute
  '/admin/managers': typeof AdminManagersRoute
  '/admin/matches/': typeof AdminMatchesIndexRoute
  '/admin/matches/$matchId': typeof AdminMatchesMatchIdRoute
  '/admin/news': typeof AdminNewsRoute
  '/admin/organizers': typeof AdminOrganizersRoute
  '/admin/players/': typeof AdminPlayersIndexRoute
  '/admin/players/$playerId': typeof AdminPlayersPlayerIdRoute
  '/admin/seasons/': typeof AdminSeasonsIndexRoute
  '/admin/seasons/$seasonId': typeof AdminSeasonsSeasonIdRoute
  '/admin/sponsors': typeof AdminSponsorsRoute
  '/admin/users': typeof AdminUsersRoute
  '/admin/predictions': typeof AdminPredictionsRoute
  '/admin/teams/': typeof AdminTeamsIndexRoute
  '/admin/teams/$teamId': typeof AdminTeamsTeamIdRoute
  '/admin/venues': typeof AdminVenuesRoute
  '/admin/settings': typeof AdminSettingsRoute
  '/logout': typeof LogoutRoute
}

export interface FileRoutesByTo {
  '/login': typeof LoginRoute
  '/register': typeof RegisterRoute
  '/verify-email': typeof VerifyEmailRoute
  '/set-password': typeof SetPasswordRoute
  '/profile': typeof ProfileRoute
  '/news': typeof NewsIndexRoute
  '/news/$slug': typeof NewsSlugRoute
  '/': typeof IndexRoute
  '/admin/login': typeof AdminLoginRoute
  '/matches': typeof MatchesIndexRoute
  '/matches/$matchId': typeof MatchesMatchIdRoute
  '/standings': typeof StandingsIndexRoute
  '/players/$playerId': typeof PlayersPlayerIdRoute
  '/teams/$teamId': typeof TeamsTeamIdRoute
  '/predictions': typeof PredictionsRoute
  '/my-predictions': typeof MyPredictionsRoute
  '/prediction-results': typeof PredictionResultsRoute
  '/admin/dashboard': typeof AdminDashboardRoute
  '/admin/auctions': typeof AdminAuctionsRoute
  '/admin/managers': typeof AdminManagersRoute
  '/admin/matches': typeof AdminMatchesIndexRoute
  '/admin/matches/$matchId': typeof AdminMatchesMatchIdRoute
  '/admin/news': typeof AdminNewsRoute
  '/admin/organizers': typeof AdminOrganizersRoute
  '/admin/players': typeof AdminPlayersIndexRoute
  '/admin/players/$playerId': typeof AdminPlayersPlayerIdRoute
  '/admin/seasons': typeof AdminSeasonsIndexRoute
  '/admin/seasons/$seasonId': typeof AdminSeasonsSeasonIdRoute
  '/admin/sponsors': typeof AdminSponsorsRoute
  '/admin/users': typeof AdminUsersRoute
  '/admin/predictions': typeof AdminPredictionsRoute
  '/admin/teams': typeof AdminTeamsIndexRoute
  '/admin/teams/$teamId': typeof AdminTeamsTeamIdRoute
  '/admin/venues': typeof AdminVenuesRoute
  '/admin/settings': typeof AdminSettingsRoute
  '/logout': typeof LogoutRoute
}

export interface FileRoutesById {
  '/login': typeof LoginRoute
  '/register': typeof RegisterRoute
  '/verify-email': typeof VerifyEmailRoute
  '/set-password': typeof SetPasswordRoute
  '/profile': typeof ProfileRoute
  '/news/': typeof NewsIndexRoute
  '/news/$slug': typeof NewsSlugRoute
  __root__: typeof rootRouteImport
  '/_user': typeof UserLayoutRoute
  '/_admin': typeof AdminLayoutRoute
  '/': typeof IndexRoute
  '/admin/login': typeof AdminLoginRoute
  '/matches/': typeof MatchesIndexRoute
  '/matches/$matchId': typeof MatchesMatchIdRoute
  '/standings/': typeof StandingsIndexRoute
  '/players/$playerId': typeof PlayersPlayerIdRoute
  '/teams/$teamId': typeof TeamsTeamIdRoute
  '/predictions': typeof PredictionsRoute
  '/my-predictions': typeof MyPredictionsRoute
  '/prediction-results': typeof PredictionResultsRoute
  '/admin/dashboard': typeof AdminDashboardRoute
  '/admin/auctions': typeof AdminAuctionsRoute
  '/admin/managers': typeof AdminManagersRoute
  '/admin/matches/': typeof AdminMatchesIndexRoute
  '/admin/news': typeof AdminNewsRoute
  '/admin/organizers': typeof AdminOrganizersRoute
  '/admin/players/': typeof AdminPlayersIndexRoute
  '/admin/players/$playerId': typeof AdminPlayersPlayerIdRoute
  '/admin/seasons/': typeof AdminSeasonsIndexRoute
  '/admin/seasons/$seasonId': typeof AdminSeasonsSeasonIdRoute
  '/admin/sponsors': typeof AdminSponsorsRoute
  '/admin/users': typeof AdminUsersRoute
  '/admin/predictions': typeof AdminPredictionsRoute
  '/admin/teams/': typeof AdminTeamsIndexRoute
  '/admin/teams/$teamId': typeof AdminTeamsTeamIdRoute
  '/admin/venues': typeof AdminVenuesRoute
  '/admin/settings': typeof AdminSettingsRoute
  '/logout': typeof LogoutRoute
}

export interface FileRouteTypes {
  fileRoutesByFullPath: FileRoutesByFullPath
  fullPaths:
    | '/login'
    | '/register'
    | '/verify-email'
    | '/set-password'
    | '/profile'
    | '/news/'
    | '/news/$slug'
    | '/'
    | '/admin/login'
    | '/matches/'
    | '/matches/$matchId'
    | '/standings/'
    | '/players/$playerId'
    | '/teams/$teamId'
    | '/predictions'
    | '/my-predictions'
    | '/prediction-results'
    | '/admin/dashboard'
    | '/admin/auctions'
    | '/admin/managers'
    | '/admin/matches/'
    | '/admin/matches/$matchId'
    | '/admin/news'
    | '/admin/organizers'
    | '/admin/players/'
    | '/admin/players/$playerId'
    | '/admin/seasons/'
    | '/admin/seasons/$seasonId'
    | '/admin/sponsors'
    | '/admin/users'
    | '/admin/predictions'
    | '/admin/teams/'
    | '/admin/teams/$teamId'
    | '/admin/venues'
    | '/admin/settings'
    | '/logout'
  fileRoutesByTo: FileRoutesByTo
  to:
    | '/login'
    | '/register'
    | '/verify-email'
    | '/set-password'
    | '/profile'
    | '/news'
    | '/news/$slug'
    | '/'
    | '/admin/login'
    | '/matches'
    | '/matches/$matchId'
    | '/standings'
    | '/players/$playerId'
    | '/teams/$teamId'
    | '/predictions'
    | '/my-predictions'
    | '/prediction-results'
    | '/admin/dashboard'
    | '/admin/auctions'
    | '/admin/managers'
    | '/admin/matches'
    | '/admin/matches/$matchId'
    | '/admin/news'
    | '/admin/organizers'
    | '/admin/players'
    | '/admin/players/$playerId'
    | '/admin/seasons'
    | '/admin/seasons/$seasonId'
    | '/admin/sponsors'
    | '/admin/users'
    | '/admin/predictions'
    | '/admin/teams'
    | '/admin/teams/$teamId'
    | '/admin/venues'
    | '/admin/settings'
    | '/logout'
  id:
    | '/login'
    | '/register'
    | '/verify-email'
    | '/set-password'
    | '/profile'
    | '/news/'
    | '/news/$slug'
    | '__root__'
    | '/_user'
    | '/_admin'
    | '/'
    | '/admin/login'
    | '/matches/'
    | '/matches/$matchId'
    | '/standings/'
    | '/players/$playerId'
    | '/teams/$teamId'
    | '/predictions'
    | '/my-predictions'
    | '/prediction-results'
    | '/admin/dashboard'
    | '/admin/auctions'
    | '/admin/managers'
    | '/admin/matches/'
    | '/admin/news'
    | '/admin/organizers'
    | '/admin/players/'
    | '/admin/players/$playerId'
    | '/admin/seasons/'
    | '/admin/seasons/$seasonId'
    | '/admin/sponsors'
    | '/admin/users'
    | '/admin/predictions'
    | '/admin/teams/'
    | '/admin/teams/$teamId'
    | '/admin/venues'
    | '/admin/settings'
    | '/logout'
  fileRoutesById: FileRoutesById
}

export interface RootRouteChildren {
  UserLayoutRoute: typeof UserLayoutRoute
  AdminLayoutRoute: typeof AdminLayoutRoute
}
export interface UserLayoutRouteChildren {
  LoginRoute: typeof LoginRoute
  RegisterRoute: typeof RegisterRoute
  VerifyEmailRoute: typeof VerifyEmailRoute
  SetPasswordRoute: typeof SetPasswordRoute
  ProfileRoute: typeof ProfileRoute
  NewsIndexRoute: typeof NewsIndexRoute
  NewsSlugRoute: typeof NewsSlugRoute
  LogoutRoute: typeof LogoutRoute
  IndexRoute: typeof IndexRoute
  AdminLoginRoute: typeof AdminLoginRoute
  MatchesIndexRoute: typeof MatchesIndexRoute
  MatchesMatchIdRoute: typeof MatchesMatchIdRoute
  StandingsIndexRoute: typeof StandingsIndexRoute
  PlayersPlayerIdRoute: typeof PlayersPlayerIdRoute
  TeamsTeamIdRoute: typeof TeamsTeamIdRoute
  PredictionsRoute: typeof PredictionsRoute
  MyPredictionsRoute: typeof MyPredictionsRoute
  PredictionResultsRoute: typeof PredictionResultsRoute
}
export interface AdminLayoutRouteChildren {
  AdminDashboardRoute: typeof AdminDashboardRoute
  AdminAuctionsRoute: typeof AdminAuctionsRoute
  AdminManagersRoute: typeof AdminManagersRoute
  AdminMatchesIndexRoute: typeof AdminMatchesIndexRoute
  AdminMatchesMatchIdRoute: typeof AdminMatchesMatchIdRoute
  AdminNewsRoute: typeof AdminNewsRoute
  AdminOrganizersRoute: typeof AdminOrganizersRoute
  AdminPlayersIndexRoute: typeof AdminPlayersIndexRoute
  AdminPlayersPlayerIdRoute: typeof AdminPlayersPlayerIdRoute
  AdminSeasonsIndexRoute: typeof AdminSeasonsIndexRoute
  AdminSeasonsSeasonIdRoute: typeof AdminSeasonsSeasonIdRoute
  AdminSponsorsRoute: typeof AdminSponsorsRoute
  AdminUsersRoute: typeof AdminUsersRoute
  AdminPredictionsRoute: typeof AdminPredictionsRoute
  AdminTeamsIndexRoute: typeof AdminTeamsIndexRoute
  AdminTeamsTeamIdRoute: typeof AdminTeamsTeamIdRoute
  AdminVenuesRoute: typeof AdminVenuesRoute
  AdminSettingsRoute: typeof AdminSettingsRoute
}

declare module '@tanstack/react-router' {
  interface FileRoutesByPath {
    '/': { id: '/'; path: '/'; fullPath: '/'; preLoaderRoute: typeof IndexRouteImport; parentRoute: typeof UserLayoutRoute }
    '/login': { id: '/login'; path: '/login'; fullPath: '/login'; preLoaderRoute: typeof LoginRouteImport; parentRoute: typeof UserLayoutRoute }
    '/register': { id: '/register'; path: '/register'; fullPath: '/register'; preLoaderRoute: typeof RegisterRouteImport; parentRoute: typeof UserLayoutRoute }
    '/verify-email': { id: '/verify-email'; path: '/verify-email'; fullPath: '/verify-email'; preLoaderRoute: typeof VerifyEmailRouteImport; parentRoute: typeof UserLayoutRoute }
    '/set-password': { id: '/set-password'; path: '/set-password'; fullPath: '/set-password'; preLoaderRoute: typeof SetPasswordRouteImport; parentRoute: typeof UserLayoutRoute }
    '/profile': { id: '/profile'; path: '/profile'; fullPath: '/profile'; preLoaderRoute: typeof ProfileRouteImport; parentRoute: typeof UserLayoutRoute }
    '/news/': { id: '/news/'; path: '/news'; fullPath: '/news/'; preLoaderRoute: typeof NewsIndexRouteImport; parentRoute: typeof UserLayoutRoute }
    '/news/$slug': { id: '/news/$slug'; path: '/news/$slug'; fullPath: '/news/$slug'; preLoaderRoute: typeof NewsSlugRouteImport; parentRoute: typeof UserLayoutRoute }
    '/admin/login': { id: '/admin/login'; path: '/admin/login'; fullPath: '/admin/login'; preLoaderRoute: typeof AdminLoginRouteImport; parentRoute: typeof UserLayoutRoute }
    '/matches/': { id: '/matches/'; path: '/matches'; fullPath: '/matches/'; preLoaderRoute: typeof MatchesIndexRouteImport; parentRoute: typeof UserLayoutRoute }
    '/matches/$matchId': { id: '/matches/$matchId'; path: '/matches/$matchId'; fullPath: '/matches/$matchId'; preLoaderRoute: typeof MatchesMatchIdRouteImport; parentRoute: typeof UserLayoutRoute }
    '/standings/': { id: '/standings/'; path: '/standings'; fullPath: '/standings/'; preLoaderRoute: typeof StandingsIndexRouteImport; parentRoute: typeof UserLayoutRoute }
    '/players/$playerId': { id: '/players/$playerId'; path: '/players/$playerId'; fullPath: '/players/$playerId'; preLoaderRoute: typeof PlayersPlayerIdRouteImport; parentRoute: typeof UserLayoutRoute }
    '/teams/$teamId': { id: '/teams/$teamId'; path: '/teams/$teamId'; fullPath: '/teams/$teamId'; preLoaderRoute: typeof TeamsTeamIdRouteImport; parentRoute: typeof UserLayoutRoute }
    '/predictions': { id: '/predictions'; path: '/predictions'; fullPath: '/predictions'; preLoaderRoute: typeof PredictionsRouteImport; parentRoute: typeof UserLayoutRoute }
    '/my-predictions': { id: '/my-predictions'; path: '/my-predictions'; fullPath: '/my-predictions'; preLoaderRoute: typeof MyPredictionsRouteImport; parentRoute: typeof UserLayoutRoute }
    '/prediction-results': { id: '/prediction-results'; path: '/prediction-results'; fullPath: '/prediction-results'; preLoaderRoute: typeof PredictionResultsRouteImport; parentRoute: typeof UserLayoutRoute }
    '/logout': { id: '/logout'; path: '/logout'; fullPath: '/logout'; preLoaderRoute: typeof LogoutRouteImport; parentRoute: typeof UserLayoutRoute }
    '/admin/dashboard': { id: '/admin/dashboard'; path: '/admin/dashboard'; fullPath: '/admin/dashboard'; preLoaderRoute: typeof AdminDashboardRouteImport; parentRoute: typeof AdminLayoutRoute }
    '/admin/auctions': { id: '/admin/auctions'; path: '/admin/auctions'; fullPath: '/admin/auctions'; preLoaderRoute: typeof AdminAuctionsRouteImport; parentRoute: typeof AdminLayoutRoute }
    '/admin/managers': { id: '/admin/managers'; path: '/admin/managers'; fullPath: '/admin/managers'; preLoaderRoute: typeof AdminManagersRouteImport; parentRoute: typeof AdminLayoutRoute }
    '/admin/matches/': { id: '/admin/matches/'; path: '/admin/matches'; fullPath: '/admin/matches/'; preLoaderRoute: typeof AdminMatchesIndexRouteImport; parentRoute: typeof AdminLayoutRoute }
    '/admin/matches/$matchId': { id: '/admin/matches/$matchId'; path: '/admin/matches/$matchId'; fullPath: '/admin/matches/$matchId'; preLoaderRoute: typeof AdminMatchesMatchIdRouteImport; parentRoute: typeof AdminLayoutRoute }
    '/admin/news': { id: '/admin/news'; path: '/admin/news'; fullPath: '/admin/news'; preLoaderRoute: typeof AdminNewsRouteImport; parentRoute: typeof AdminLayoutRoute }
    '/admin/organizers': { id: '/admin/organizers'; path: '/admin/organizers'; fullPath: '/admin/organizers'; preLoaderRoute: typeof AdminOrganizersRouteImport; parentRoute: typeof AdminLayoutRoute }
    '/admin/players/': { id: '/admin/players/'; path: '/admin/players'; fullPath: '/admin/players/'; preLoaderRoute: typeof AdminPlayersIndexRouteImport; parentRoute: typeof AdminLayoutRoute }
    '/admin/players/$playerId': { id: '/admin/players/$playerId'; path: '/admin/players/$playerId'; fullPath: '/admin/players/$playerId'; preLoaderRoute: typeof AdminPlayersPlayerIdRouteImport; parentRoute: typeof AdminLayoutRoute }
    '/admin/seasons/': { id: '/admin/seasons/'; path: '/admin/seasons'; fullPath: '/admin/seasons/'; preLoaderRoute: typeof AdminSeasonsIndexRouteImport; parentRoute: typeof AdminLayoutRoute }
    '/admin/seasons/$seasonId': { id: '/admin/seasons/$seasonId'; path: '/admin/seasons/$seasonId'; fullPath: '/admin/seasons/$seasonId'; preLoaderRoute: typeof AdminSeasonsSeasonIdRouteImport; parentRoute: typeof AdminLayoutRoute }
    '/admin/sponsors': { id: '/admin/sponsors'; path: '/admin/sponsors'; fullPath: '/admin/sponsors'; preLoaderRoute: typeof AdminSponsorsRouteImport; parentRoute: typeof AdminLayoutRoute }
    '/admin/users': { id: '/admin/users'; path: '/admin/users'; fullPath: '/admin/users'; preLoaderRoute: typeof AdminUsersRouteImport; parentRoute: typeof AdminLayoutRoute }
    '/admin/predictions': { id: '/admin/predictions'; path: '/admin/predictions'; fullPath: '/admin/predictions'; preLoaderRoute: typeof AdminPredictionsRouteImport; parentRoute: typeof AdminLayoutRoute }
    '/admin/teams/': { id: '/admin/teams/'; path: '/admin/teams'; fullPath: '/admin/teams/'; preLoaderRoute: typeof AdminTeamsIndexRouteImport; parentRoute: typeof AdminLayoutRoute }
    '/admin/teams/$teamId': { id: '/admin/teams/$teamId'; path: '/admin/teams/$teamId'; fullPath: '/admin/teams/$teamId'; preLoaderRoute: typeof AdminTeamsTeamIdRouteImport; parentRoute: typeof AdminLayoutRoute }
    '/admin/venues': { id: '/admin/venues'; path: '/admin/venues'; fullPath: '/admin/venues'; preLoaderRoute: typeof AdminVenuesRouteImport; parentRoute: typeof AdminLayoutRoute }
    '/admin/settings': { id: '/admin/settings'; path: '/admin/settings'; fullPath: '/admin/settings'; preLoaderRoute: typeof AdminSettingsRouteImport; parentRoute: typeof AdminLayoutRoute }
    '/logout': { id: '/logout'; path: '/logout'; fullPath: '/logout'; preLoaderRoute: typeof LogoutRouteImport; parentRoute: typeof AdminLayoutRoute }
  }
}

const userLayoutRouteChildren: UserLayoutRouteChildren = {
  IndexRoute,
  LoginRoute,
  RegisterRoute,
  VerifyEmailRoute,
  SetPasswordRoute,
  ProfileRoute,
  NewsIndexRoute,
  NewsSlugRoute,
  LogoutRoute,
  AdminLoginRoute,
  MatchesIndexRoute,
  MatchesMatchIdRoute,
  StandingsIndexRoute,
  PlayersPlayerIdRoute,
  TeamsTeamIdRoute,
  PredictionsRoute,
  MyPredictionsRoute,
  PredictionResultsRoute,
}
const adminLayoutRouteChildren: AdminLayoutRouteChildren = {
  AdminDashboardRoute,
  AdminAuctionsRoute,
  AdminManagersRoute,
  AdminMatchesIndexRoute,
  AdminMatchesMatchIdRoute,
  AdminNewsRoute,
  AdminOrganizersRoute,
  AdminPlayersIndexRoute,
  AdminPlayersPlayerIdRoute,
  AdminSeasonsIndexRoute,
  AdminSeasonsSeasonIdRoute,
  AdminSponsorsRoute,
  AdminUsersRoute,
  AdminPredictionsRoute,
  AdminTeamsIndexRoute,
  AdminTeamsTeamIdRoute,
  AdminVenuesRoute,
  AdminSettingsRoute,
}
const rootRouteChildren: RootRouteChildren = {
  UserLayoutRoute: UserLayoutRoute._addFileChildren(userLayoutRouteChildren),
  AdminLayoutRoute: AdminLayoutRoute._addFileChildren(adminLayoutRouteChildren),
}

export const routeTree = rootRouteImport
  ._addFileChildren(rootRouteChildren)
  ._addFileTypes<FileRouteTypes>()
