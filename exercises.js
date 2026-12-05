// SPDX-License-Identifier: GPL-2.0-only
// Exercices adaptés du noyau Linux v6.12, include/linux/list.h (GPL-2.0).
// Les solutions et les tests restent côté serveur.
const exercises = [
  {
    id: "init",
    phase: 1,
    title: "Initialiser une liste",
    difficulty: "Débutant",
    lesson: "Une liste vide pointe vers sa propre tête dans les deux sens.",
    objective: "Complète l’initialisation du pointeur prev avec WRITE_ONCE.",
    hint: "Inspire-toi de la ligne qui initialise next.",
    initialCode:
      "static inline void INIT_LIST_HEAD(struct list_head *list)\n{\n    WRITE_ONCE(list->next, list);\n    // Initialise prev ici.\n}",
    solution:
      "static inline void INIT_LIST_HEAD(struct list_head *list)\n{\n    WRITE_ONCE(list->next, list);\n    WRITE_ONCE(list->prev, list);\n}",
    sourceUrl:
      "https://github.com/torvalds/linux/blob/v6.12/include/linux/list.h#L27-L39",
    test: 'int main(void) { struct list_head head = {0}; INIT_LIST_HEAD(&head); assert(head.next == &head && head.prev == &head); puts("Test réussi : la liste vide pointe vers elle-même."); return 0; }',
  },
  {
    id: "empty",
    phase: 2,
    title: "Reconnaître une liste vide",
    difficulty: "Débutant",
    lesson: "La tête d’une liste vide pointe vers elle-même.",
    objective: "Retourne vrai si le pointeur next de head désigne head.",
    hint: "Compare READ_ONCE(head->next) avec head.",
    initialCode:
      "static inline int list_empty(const struct list_head *head)\n{\n    // Retourne le résultat de la comparaison.\n}",
    solution:
      "static inline int list_empty(const struct list_head *head)\n{\n    return READ_ONCE(head->next) == head;\n}",
    sourceUrl:
      "https://github.com/torvalds/linux/blob/v6.12/include/linux/list.h#L367-L374",
    test: 'int main(void) { struct list_head head, item; head.next = &head; assert(list_empty(&head)); head.next = &item; assert(!list_empty(&head)); puts("Tests réussis : liste vide et liste non vide."); return 0; }',
  },
  {
    id: "add",
    phase: 3,
    title: "Ajouter en tête",
    difficulty: "Intermédiaire",
    lesson:
      "L’insertion en tête place le nouvel élément entre la tête et son ancien suivant.",
    objective: "Appelle __list_add avec new, head, puis le suivant de head.",
    hint: "Le troisième argument est head->next.",
    initialCode:
      "static inline void list_add(struct list_head *new, struct list_head *head)\n{\n    // Insère new entre head et son suivant.\n}",
    solution:
      "static inline void list_add(struct list_head *new, struct list_head *head)\n{\n    __list_add(new, head, head->next);\n}",
    sourceUrl:
      "https://github.com/torvalds/linux/blob/v6.12/include/linux/list.h#L158-L170",
    test: 'int main(void) { struct list_head h, a, b; h.next = &a; h.prev = &a; a.next = &h; a.prev = &h; list_add(&b, &h); assert(h.next == &b && b.prev == &h && b.next == &a && a.prev == &b && a.next == &h && h.prev == &a); puts("Test réussi : insertion en tête."); return 0; }',
  },
  {
    id: "tail",
    phase: 4,
    title: "Ajouter en fin",
    difficulty: "Intermédiaire",
    lesson:
      "L’insertion en fin place le nouvel élément entre l’ancien dernier et la tête.",
    objective: "Appelle __list_add avec new, le précédent de head, puis head.",
    hint: "L’ancien dernier élément est head->prev.",
    initialCode:
      "static inline void list_add_tail(struct list_head *new, struct list_head *head)\n{\n    // Insère new à la fin de la liste.\n}",
    solution:
      "static inline void list_add_tail(struct list_head *new, struct list_head *head)\n{\n    __list_add(new, head->prev, head);\n}",
    sourceUrl:
      "https://github.com/torvalds/linux/blob/v6.12/include/linux/list.h#L173-L184",
    test: 'int main(void) { struct list_head h, a, b; h.next = &a; h.prev = &a; a.next = &h; a.prev = &h; list_add_tail(&b, &h); assert(h.next == &a && a.next == &b && b.prev == &a && b.next == &h && h.prev == &b); puts("Test réussi : insertion en fin."); return 0; }',
  },
  {
    id: "delete",
    phase: 5,
    title: "Relier les voisins",
    difficulty: "Avancé",
    lesson: "Supprimer un élément implique de relier ses voisins entre eux.",
    objective: "Complète la mise à jour du pointeur prev du nœud next.",
    hint: "Le précédent de next doit devenir prev.",
    initialCode:
      "static inline void __list_del(struct list_head *prev, struct list_head *next)\n{\n    // Mets à jour le pointeur prev de next.\n    WRITE_ONCE(prev->next, next);\n}",
    solution:
      "static inline void __list_del(struct list_head *prev, struct list_head *next)\n{\n    next->prev = prev;\n    WRITE_ONCE(prev->next, next);\n}",
    sourceUrl:
      "https://github.com/torvalds/linux/blob/v6.12/include/linux/list.h#L186-L197",
    test: 'int main(void) { struct list_head prev, next; prev.next = 0; next.prev = 0; __list_del(&prev, &next); assert(prev.next == &next && next.prev == &prev); puts("Test réussi : les deux voisins sont reliés."); return 0; }',
  },
  {
    id: "move",
    phase: 6,
    title: "Déplacer un élément",
    difficulty: "Avancé",
    lesson:
      "Déplacer une entrée nécessite de la retirer de sa liste puis de l’ajouter à une autre.",
    objective:
      "Complète la fonction en ajoutant list en tête de la liste head.",
    hint: "Utilise list_add avec l’entrée puis la tête.",
    initialCode:
      "static inline void list_move(struct list_head *list, struct list_head *head)\n{\n    __list_del_entry(list);\n    // Ajoute list à head.\n}",
    solution:
      "static inline void list_move(struct list_head *list, struct list_head *head)\n{\n    __list_del_entry(list);\n    list_add(list, head);\n}",
    sourceUrl:
      "https://github.com/torvalds/linux/blob/v6.12/include/linux/list.h#L291-L300",
    test: 'int main(void) { struct list_head a, b, item; a.next = &item; a.prev = &item; item.next = &a; item.prev = &a; b.next = &b; b.prev = &b; list_move(&item, &b); assert(a.next == &a && a.prev == &a && b.next == &item && b.prev == &item && item.next == &b && item.prev == &b); puts("Test réussi : l’entrée a changé de liste."); return 0; }',
  },
];
const holes = {
  init: [
    {
      fragment: "    WRITE_ONCE(list->next, list);",
      objective:
        "Initialise le pointeur next avec WRITE_ONCE pour que la liste pointe vers elle-même.",
      hint: "Utilise list comme nouvelle valeur du pointeur next.",
    },
    {
      fragment: "    WRITE_ONCE(list->prev, list);",
      objective:
        "Initialise le pointeur prev avec WRITE_ONCE pour que la liste pointe vers elle-même.",
      hint: "Utilise list comme nouvelle valeur du pointeur prev.",
    },
  ],
  empty: [
    {
      fragment: "    return READ_ONCE(head->next) == head;",
      objective: "Retourne vrai si le pointeur next de head désigne head.",
      hint: "Compare READ_ONCE(head->next) avec head.",
    },
  ],
  add: [
    {
      fragment: "    __list_add(new, head, head->next);",
      objective: "Insère new entre head et son suivant avec __list_add.",
      hint: "Le troisième argument est head->next.",
    },
  ],
  tail: [
    {
      fragment: "    __list_add(new, head->prev, head);",
      objective: "Insère new entre le dernier élément et head avec __list_add.",
      hint: "L’ancien dernier élément est head->prev.",
    },
  ],
  delete: [
    {
      fragment: "    next->prev = prev;",
      objective: "Relie le précédent de next à prev.",
      hint: "Modifie next->prev.",
    },
    {
      fragment: "    WRITE_ONCE(prev->next, next);",
      objective: "Relie le suivant de prev à next avec WRITE_ONCE.",
      hint: "Modifie prev->next.",
    },
  ],
  move: [
    {
      fragment: "    __list_del_entry(list);",
      objective:
        "Retire list de sa liste actuelle avant de l’ajouter ailleurs.",
      hint: "Utilise __list_del_entry.",
    },
    {
      fragment: "    list_add(list, head);",
      objective: "Ajoute list en tête de la liste head.",
      hint: "Utilise list_add avec l’entrée puis la tête.",
    },
  ],
};
const header = `#include <assert.h>\n#include <stdio.h>\n#include <stdbool.h>\n#include <stddef.h>\n#include <stdint.h>\nstruct list_head { struct list_head *next, *prev; };\n#define WRITE_ONCE(x, v) ((x) = (v))\n#define READ_ONCE(x) (x)\n`;
function harness(exercise) {
  const helpers = {
    __list_add:
      "static inline void __list_add(struct list_head *entry, struct list_head *prev, struct list_head *next) { next->prev = entry; entry->next = next; entry->prev = prev; prev->next = entry; }",
    __list_del_entry:
      "static inline void __list_del_entry(struct list_head *entry) { entry->prev->next = entry->next; entry->next->prev = entry->prev; }",
    INIT_LIST_HEAD:
      "static inline void INIT_LIST_HEAD(struct list_head *head) { WRITE_ONCE(head->next, head); WRITE_ONCE(head->prev, head); }",
    list_add:
      "static inline void list_add(struct list_head *entry, struct list_head *head) { entry->next = head->next; entry->prev = head; head->next->prev = entry; head->next = entry; }",
    list_add_tail:
      "static inline void list_add_tail(struct list_head *entry, struct list_head *head) { entry->prev = head->prev; entry->next = head; head->prev->next = entry; head->prev = entry; }",
    list_empty:
      "static inline int list_empty(const struct list_head *head) { return READ_ONCE(head->next) == head; }",
    list_del_init:
      "static inline void list_del_init(struct list_head *entry) { entry->prev->next = entry->next; entry->next->prev = entry->prev; WRITE_ONCE(entry->next, entry); WRITE_ONCE(entry->prev, entry); }",
    list_move:
      "static inline void list_move(struct list_head *entry, struct list_head *head) { entry->prev->next = entry->next; entry->next->prev = entry->prev; entry->next = head->next; entry->prev = head; head->next->prev = entry; head->next = entry; }",
  };
  const source = exercise.solution || "";
  return (
    header +
    Object.entries(helpers)
      .filter(
        ([name]) =>
          !new RegExp(
            `(?:^|\\n)\\s*(?:static\\s+)?(?:inline\\s+)?(?:void|int|bool)\\s+${name}\\s*\\(`,
          ).test(source),
      )
      .map(([, implementation]) => `${implementation}\n`)
      .join("")
  );
}
function publicExercise(exercise) {
  const { solution, test, ...result } = exercise;
  return result;
}
module.exports = { exercises, holes, harness, publicExercise };
