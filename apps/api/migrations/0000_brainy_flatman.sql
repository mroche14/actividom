CREATE TABLE `alerte` (
	`id` text PRIMARY KEY NOT NULL,
	`joueur_id` text NOT NULL,
	`libelle` text,
	`centre_lat` real,
	`centre_lng` real,
	`rayon_km` real,
	`communes` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`joueur_id`) REFERENCES `joueur`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `autorisation` (
	`id` text PRIMARY KEY NOT NULL,
	`terrain_id` text NOT NULL,
	`institution_id` text,
	`statut` text DEFAULT 'demandee' NOT NULL,
	`document_url` text,
	`validite_debut` integer,
	`validite_fin` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`terrain_id`) REFERENCES `terrain`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`institution_id`) REFERENCES `institution`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `carte` (
	`joueur_id` text PRIMARY KEY NOT NULL,
	`vitesse` integer,
	`technique` integer,
	`passe` integer,
	`defense` integer,
	`physique` integer,
	`fair_play` integer,
	`note_globale` integer,
	`nb_notes` integer DEFAULT 0 NOT NULL,
	`statut` text DEFAULT 'en_calibration' NOT NULL,
	`reevaluation_demandee` integer DEFAULT false NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`joueur_id`) REFERENCES `joueur`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `contact` (
	`id` text PRIMARY KEY NOT NULL,
	`nom` text NOT NULL,
	`role` text,
	`telephone` text,
	`institution_id` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`institution_id`) REFERENCES `institution`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `inscription` (
	`id` text PRIMARY KEY NOT NULL,
	`seance_id` text NOT NULL,
	`joueur_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`seance_id`) REFERENCES `seance`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`joueur_id`) REFERENCES `joueur`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `inscription_seance_id_joueur_id_unique` ON `inscription` (`seance_id`,`joueur_id`);--> statement-breakpoint
CREATE TABLE `institution` (
	`id` text PRIMARY KEY NOT NULL,
	`nom` text NOT NULL,
	`type` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `joueur` (
	`id` text PRIMARY KEY NOT NULL,
	`pseudo` text NOT NULL,
	`avatar_url` text,
	`poste_prefere` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `note` (
	`id` text PRIMARY KEY NOT NULL,
	`seance_id` text NOT NULL,
	`rater_joueur_id` text NOT NULL,
	`cible_joueur_id` text NOT NULL,
	`vitesse` integer NOT NULL,
	`technique` integer NOT NULL,
	`passe` integer NOT NULL,
	`defense` integer NOT NULL,
	`physique` integer NOT NULL,
	`fair_play` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`seance_id`) REFERENCES `seance`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`rater_joueur_id`) REFERENCES `joueur`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`cible_joueur_id`) REFERENCES `joueur`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `note_seance_id_rater_joueur_id_cible_joueur_id_unique` ON `note` (`seance_id`,`rater_joueur_id`,`cible_joueur_id`);--> statement-breakpoint
CREATE TABLE `push_subscription` (
	`id` text PRIMARY KEY NOT NULL,
	`joueur_id` text NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`joueur_id`) REFERENCES `joueur`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `seance` (
	`id` text PRIMARY KEY NOT NULL,
	`terrain_id` text NOT NULL,
	`organisateur_joueur_id` text NOT NULL,
	`debut` integer NOT NULL,
	`joueur_ideal` integer,
	`description` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`terrain_id`) REFERENCES `terrain`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`organisateur_joueur_id`) REFERENCES `joueur`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `terrain` (
	`id` text PRIMARY KEY NOT NULL,
	`nom` text NOT NULL,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	`commune` text,
	`nature_acces` text DEFAULT 'libre' NOT NULL,
	`eclairage` text DEFAULT 'sans' NOT NULL,
	`notes` text,
	`cree_par_joueur_id` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`cree_par_joueur_id`) REFERENCES `joueur`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `terrain_contact` (
	`terrain_id` text NOT NULL,
	`contact_id` text NOT NULL,
	`role` text DEFAULT 'autorisation' NOT NULL,
	FOREIGN KEY (`terrain_id`) REFERENCES `terrain`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`contact_id`) REFERENCES `contact`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `terrain_contact_terrain_id_contact_id_role_unique` ON `terrain_contact` (`terrain_id`,`contact_id`,`role`);