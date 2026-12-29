// The themes for Word Search. To add one, copy a line. Use single words of 3 to 10 letters.
JG.wordSearchThemes = Object.fromEntries(Object.entries({
    Animals: 'badger beaver buffalo camel cheetah donkey elephant ferret giraffe hamster hedgehog kangaroo leopard lizard monkey otter panda rabbit raccoon squirrel tiger walrus weasel wolf zebra',
    Food: 'bagel burrito cheese cookie curry dumpling falafel hummus lasagna muffin noodles omelet pancake pasta pizza pretzel pudding ravioli salad sandwich sausage soup taco toast waffle',
    'Fruit and vegetables': 'apricot avocado banana blueberry broccoli cabbage carrot celery cherry coconut cucumber eggplant garlic grape kiwi lemon lettuce mango onion papaya peach pumpkin radish spinach turnip',
    Space: 'asteroid astronaut aurora comet cosmos crater eclipse galaxy gravity jupiter launch lunar mars mercury meteor nebula neptune orbit planet rocket satellite saturn telescope uranus venus',
    Weather: 'blizzard breeze climate cloud cyclone drizzle drought flood forecast frost hail humid hurricane lightning mist monsoon overcast rainbow shower sleet snow storm sunshine thunder tornado',
    Music: 'banjo bass cello chorus clarinet concert drum flute guitar harmony harp jazz melody opera orchestra piano rhythm saxophone singer tempo trombone trumpet tuba ukulele violin',
    Sports: 'archery badminton baseball boxing cricket curling cycling diving fencing football golf gymnastics handball hockey judo karate rowing rugby sailing skating soccer surfing swimming tennis volleyball',
    Ocean: 'anchor barnacle coral crab current dolphin island jellyfish kelp lagoon lighthouse lobster mussel octopus oyster penguin plankton sailor seahorse seaweed shark shrimp starfish tide turtle whale',
    Garden: 'blossom butterfly compost daffodil daisy fence fern fountain greenhouse hedge ladybug lavender lily marigold orchid petal rake rose seedling shovel soil sunflower tulip watering weeds worm',
    'Around the house': 'armchair attic balcony basement bathroom bedroom blanket bookcase candle carpet ceiling chimney cupboard curtain doorbell drawer fireplace garage hallway kitchen lamp mirror pillow stairs window',
    Travel: 'airport backpack beach camera compass cruise customs ferry flight guidebook harbor hotel journey luggage map museum passport postcard souvenir subway suitcase ticket tourist train visa',
    Jobs: 'actor architect baker barber builder butcher carpenter chef dentist doctor electrician farmer firefighter gardener janitor judge lawyer librarian mechanic nurse pilot plumber scientist tailor teacher'
}).map(([theme, words]) => [theme, words.toUpperCase().split(' ').filter(word => word.length <= 10)]));
