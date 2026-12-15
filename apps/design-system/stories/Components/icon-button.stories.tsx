import type { Meta, StoryObj } from '@storybook/react-vite';
import { IconButton } from '@welpco/ui/icon-button';
import { Flex, Text } from '@radix-ui/themes';
import { Search, X, Plus, Ellipsis, Heart } from 'lucide-react';

const meta = {
  title: 'Components/IconButton',
  component: IconButton,
  parameters: {
    layout: 'centered',
  },
  tags: ['autodocs'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['solid', 'soft', 'outline', 'ghost'],
    },
    color: {
      control: 'select',
      options: ['gray', 'blue', 'green', 'red', 'amber'],
    },
    size: {
      control: 'select',
      options: ['1', '2', '3', '4'],
    },
  },
} satisfies Meta<typeof IconButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    children: <Search size={15} />,
    'aria-label': 'Search',
  },
};

export const Variants: Story = {
  render: () => (
    <Flex gap="3" align="center">
      <IconButton variant="solid" aria-label="Add item (solid)">
        <Plus size={15} />
      </IconButton>
      <IconButton variant="soft" aria-label="Add item (soft)">
        <Plus size={15} />
      </IconButton>
      <IconButton variant="outline" aria-label="Add item (outline)">
        <Plus size={15} />
      </IconButton>
      <IconButton variant="ghost" aria-label="Add item (ghost)">
        <Plus size={15} />
      </IconButton>
    </Flex>
  ),
};

export const Colors: Story = {
  render: () => (
    <Flex gap="3" align="center">
      <IconButton color="gray" aria-label="Favorite (gray)">
        <Heart size={15} />
      </IconButton>
      <IconButton color="blue" aria-label="Favorite (blue)">
        <Heart size={15} />
      </IconButton>
      <IconButton color="green" aria-label="Favorite (green)">
        <Heart size={15} />
      </IconButton>
      <IconButton color="red" aria-label="Favorite (red)">
        <Heart size={15} />
      </IconButton>
      <IconButton color="amber" aria-label="Favorite (amber)">
        <Heart size={15} />
      </IconButton>
    </Flex>
  ),
};

export const Sizes: Story = {
  render: () => (
    <Flex gap="3" align="center">
      <IconButton size="1" aria-label="Add (size 1)">
        <Plus size={15} />
      </IconButton>
      <IconButton size="2" aria-label="Add (size 2)">
        <Plus size={15} />
      </IconButton>
      <IconButton size="3" aria-label="Add (size 3)">
        <Plus size={15} />
      </IconButton>
      <IconButton size="4" aria-label="Add (size 4)">
        <Plus size={15} />
      </IconButton>
    </Flex>
  ),
};

export const Disabled: Story = {
  render: () => (
    <Flex gap="3" align="center">
      <IconButton disabled aria-label="Add (disabled)">
        <Plus size={15} />
      </IconButton>
      <IconButton variant="outline" disabled aria-label="Close (disabled)">
        <X size={15} />
      </IconButton>
    </Flex>
  ),
};

export const WithIcons: Story = {
  render: () => (
    <Flex gap="4" direction="column">
      <Flex gap="2" align="center">
        <IconButton aria-label="Search">
          <Search size={15} />
        </IconButton>
        <Text size="2">Search</Text>
      </Flex>
      <Flex gap="2" align="center">
        <IconButton aria-label="Add">
          <Plus size={15} />
        </IconButton>
        <Text size="2">Add</Text>
      </Flex>
      <Flex gap="2" align="center">
        <IconButton aria-label="Close">
          <X size={15} />
        </IconButton>
        <Text size="2">Close</Text>
      </Flex>
      <Flex gap="2" align="center">
        <IconButton aria-label="More options">
          <Ellipsis size={15} />
        </IconButton>
        <Text size="2">More options</Text>
      </Flex>
    </Flex>
  ),
};

